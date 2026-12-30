import { ref, computed, watch } from "vue";
import { data, today, save, run, message, roomsVersion } from "./store";
import { minutes, periods, end, type Room } from "../models/data";
import { pages, request, favorite } from "../models/api";
const labels = { free: "空闲", occupied: "占用", closed: "未开放" };
export function useRooms() {
  const defaults = () => ({
    day: today.value,
    a: 1,
    b: Math.min(2, periods.length),
    custom: false,
    start: periods[0],
    stop: end(Math.min(2, periods.length)),
    building: "",
    power: false,
    q: "",
    free: true,
    sort: "seats" as "seats" | "dorm" | "library",
  });
  const f = ref(defaults()),
    matrix = computed({
      get: () => data.value.matrix,
      set: (matrix: boolean) => {
        void save({ matrix });
      },
    }),
    detail = ref<Room>();
  const range = computed(() => {
    const v = f.value;
    return v.custom
      ? [minutes(v.start), minutes(v.stop)]
      : [minutes(periods[v.a - 1]), minutes(end(v.b))];
  });
  const invalid = computed(
    () =>
      (f.value.custom && (!f.value.start || !f.value.stop)) ||
      !(range.value[0] < range.value[1]),
  );
  const rooms = ref<Room[]>([]);
  const buildings = computed(() => [
    ...new Set(rooms.value.map((r) => r.buildingName)),
  ]);
  const loading = ref(false),
    failure = ref(""),
    retry = ref(0);
  watch(
    () => [f.value.day, ...range.value, retry.value, roomsVersion.value],
    async ([day, start, stop], _, cleanup) => {
      if (invalid.value) return;
      let stale = false;
      cleanup(() => {
        stale = true;
      });
      loading.value = true;
      failure.value = "";
      const hits = periods
        .map((p, i) =>
          minutes(p) < stop && minutes(end(i + 1)) > start ? i + 1 : 0,
        )
        .filter(Boolean);
      const query = hits.length
        ? "&weekday=" +
          day +
          "&startSection=" +
          hits[0] +
          "&endSection=" +
          hits.at(-1)
        : "";
      try {
        const rows = await pages<Room>("/classrooms?onlyFree=false" + query);
        if (!stale) rooms.value = rows;
      } catch (e) {
        if (!stale) failure.value = message(e);
      } finally {
        if (!stale) loading.value = false;
      }
    },
    { immediate: true },
  );
  function state(r: Room) {
    const [open, close] = r.openTime.split("-").map(minutes);
    if (range.value[0] < open || range.value[1] > close) return "未开放";
    return labels[r.status ?? "free"];
  }
  const sections = ref<string[]>([]);
  function show(r: Room) {
    return run(async () => {
      const result = await request<{
        sections: { status: keyof typeof labels }[];
      }>(
        "/classrooms/" +
          encodeURIComponent(r.id) +
          "/occupancy?weekday=" +
          f.value.day,
      );
      sections.value = result.sections.map((s) => labels[s.status]);
      detail.value = r;
    });
  }
  const fav = (r: Room) => r.favorited;
  function toggle(r: Room) {
    return run(
      async () => {
        await favorite("classroom", r.id, r.favorited);
        r.favorited = !r.favorited;
      },
      r.favorited ? "已取消收藏" : "已收藏",
    );
  }
  const list = computed(() => {
    const v = f.value;
    return rooms.value
      .filter(
        (r) =>
          (!v.building || v.building === r.buildingName) &&
          (!v.power || r.hasSocket) &&
          r.roomNumber.toLowerCase().includes(v.q.trim().toLowerCase()) &&
          (matrix.value || !v.free || state(r) === "空闲"),
      )
      .sort(
        (a, b) =>
          Number(fav(b)) - Number(fav(a)) ||
          (v.sort === "seats"
            ? b.capacity - a.capacity
            : v.sort === "dorm"
              ? a.distanceDorm - b.distanceDorm
              : a.distanceLibrary - b.distanceLibrary),
      );
  });
  const groups = computed(() => {
    const g: Record<string, Room[]> = {};
    for (const r of list.value)
      (g[r.buildingName + " · " + r.floor + " 层"] ??= []).push(r);
    return g;
  });
  return {
    f,
    defaults,
    matrix,
    detail,
    state,
    fav,
    toggle,
    list,
    groups,
    invalid,
    sections,
    show,
    buildings,
    loading,
    failure,
    retry,
  };
}
