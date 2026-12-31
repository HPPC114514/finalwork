import { ref, computed, watch } from "vue";
import {
  account,
  data,
  now,
  save,
  run,
  message,
  roomsVersion,
} from "./store";
import {
  addDays,
  end,
  formatShanghaiTime,
  minutes,
  periods,
  shanghaiToday,
  weekdayOfDate,
  type Room,
} from "../models/data";
import {
  cancelReservation,
  checkinReservation,
  createReservation,
  favorite,
  fetchClassroomSeats,
  fetchReservations,
  pages,
  request,
  type ClassroomSeatsDTO,
  type ReservationDisplayStatus,
  type SeatReservationDTO,
} from "../models/api";

const labels = { free: "空闲", occupied: "占用", closed: "未开放" };

export const reservationStatusLabels: Record<ReservationDisplayStatus, string> =
  {
    pending: "待签到",
    checked_in: "已签到",
    completed: "已结束",
    cancelled: "已取消",
    expired: "超时释放",
  };

export function useRooms() {
  const minDate = computed(() => shanghaiToday(now.value.getTime()));
  const maxDate = computed(() => addDays(minDate.value, 6));
  const isDemo = computed(() => account.value?.isDemo ?? true);

  const defaults = () => {
    const date = shanghaiToday(now.value.getTime());
    return {
      date,
      day: weekdayOfDate(date),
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
    };
  };

  const f = ref(defaults()),
    matrix = computed({
      get: () => data.value.matrix,
      set: (matrix: boolean) => {
        void save({ matrix });
      },
    }),
    detail = ref<Room>();

  // 日期与星期双向联动：保持在今天起 7 天范围内
  watch(
    () => f.value.date,
    (date) => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        const w = weekdayOfDate(date);
        if (f.value.day !== w) f.value.day = w;
      }
    },
  );
  watch(
    () => f.value.day,
    (day) => {
      const currentDay = weekdayOfDate(f.value.date);
      if (currentDay === day) return;
      for (let i = 0; i <= 6; i++) {
        const candidate = addDays(minDate.value, i);
        if (weekdayOfDate(candidate) === day) {
          f.value.date = candidate;
          return;
        }
      }
    },
  );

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
  const hitSections = computed(() => {
    const [start, stop] = range.value;
    return periods
      .map((p, i) =>
        minutes(p) < stop && minutes(end(i + 1)) > start ? i + 1 : 0,
      )
      .filter(Boolean);
  });

  const rooms = ref<Room[]>([]);
  const buildings = computed(() => [
    ...new Set(rooms.value.map((r) => r.buildingName)),
  ]);
  const loading = ref(false),
    failure = ref(""),
    retry = ref(0);

  watch(
    () => [
      f.value.date,
      f.value.day,
      ...range.value,
      retry.value,
      roomsVersion.value,
    ],
    async ([date, day], _, cleanup) => {
      if (invalid.value) return;
      let stale = false;
      cleanup(() => {
        stale = true;
      });
      loading.value = true;
      failure.value = "";
      const hits = hitSections.value;
      const query = hits.length
        ? "&weekday=" +
          day +
          "&date=" +
          date +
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

  // 我的预约状态
  const reservations = ref<SeatReservationDTO[]>([]);
  const myDialog = ref(false);
  const reservationsLoading = ref(false);

  async function loadReservations() {
    if (isDemo.value) {
      reservations.value = [];
      return;
    }
    reservationsLoading.value = true;
    try {
      const res = await fetchReservations();
      reservations.value = res.authenticated ? res.items : [];
    } catch {
      // 静默忽略后台刷新失败，保留现有列表
    } finally {
      reservationsLoading.value = false;
    }
  }

  watch(
    () => [account.value?.id, roomsVersion.value],
    () => {
      void loadReservations();
    },
    { immediate: true },
  );

  // 根据前端 15s 时钟动态计算展示状态和可执行按钮
  function liveState(r: SeatReservationDTO) {
    const nowMs = now.value.getTime();
    const openMs = Date.parse(r.checkinOpenAt);
    const deadlineMs = Date.parse(r.checkinDeadlineAt);
    const endMs = Date.parse(r.endAt);
    if (r.status === "cancelled") {
      return {
        displayStatus: "cancelled" as ReservationDisplayStatus,
        canCheckIn: false,
        canCancel: false,
      };
    }
    if (
      r.status === "expired" ||
      (r.status === "pending" && nowMs >= deadlineMs)
    ) {
      return {
        displayStatus: "expired" as ReservationDisplayStatus,
        canCheckIn: false,
        canCancel: false,
      };
    }
    if (r.status === "checked_in") {
      return nowMs >= endMs
        ? {
            displayStatus: "completed" as ReservationDisplayStatus,
            canCheckIn: false,
            canCancel: false,
          }
        : {
            displayStatus: "checked_in" as ReservationDisplayStatus,
            canCheckIn: false,
            canCancel: true,
          };
    }
    return {
      displayStatus: "pending" as ReservationDisplayStatus,
      canCheckIn: nowMs >= openMs && nowMs < deadlineMs,
      canCancel: nowMs < endMs,
    };
  }

  const displayReservations = computed(() =>
    reservations.value.map((r) => ({ ...r, ...liveState(r) })),
  );

  const activeReservations = computed(() =>
    displayReservations.value.filter(
      (r) => r.displayStatus === "pending" || r.displayStatus === "checked_in",
    ),
  );

  // 某条预约刚到达签到截止时间或结束时间时自动刷新服务端数据
  watch(now, (current) => {
    const nowMs = current.getTime();
    const hasExpired = reservations.value.some(
      (r) =>
        (r.status === "pending" && nowMs >= Date.parse(r.checkinDeadlineAt)) ||
        (r.status === "checked_in" && nowMs >= Date.parse(r.endAt)),
    );
    if (hasExpired) {
      void loadReservations();
      retry.value++;
      if (detail.value) void loadSeatMap(detail.value);
    }
  });

  function state(r: Room) {
    const [open, close] = r.openTime.split("-").map(minutes);
    if (range.value[0] < open || range.value[1] > close) return "未开放";
    return labels[r.status ?? "free"];
  }

  const sections = ref<string[]>([]);
  const seatMap = ref<ClassroomSeatsDTO | null>(null);
  const seatLoading = ref(false);
  const seatError = ref("");
  const selectedSeat = ref<number | null>(null);
  const occupiedSeatSet = computed(
    () => new Set(seatMap.value?.occupiedSeats ?? []),
  );

  async function loadSeatMap(r: Room) {
    const hits = hitSections.value;
    if (!hits.length) {
      seatMap.value = null;
      seatError.value = "";
      return;
    }
    seatLoading.value = true;
    seatError.value = "";
    selectedSeat.value = null;
    try {
      seatMap.value = await fetchClassroomSeats(
        r.id,
        f.value.date,
        hits[0],
        hits.at(-1) as number,
      );
    } catch (e) {
      seatMap.value = null;
      seatError.value = message(e);
    } finally {
      seatLoading.value = false;
    }
  }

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
      await loadSeatMap(r);
    });
  }

  function submitReserve() {
    const map = seatMap.value;
    const seatNo = selectedSeat.value;
    if (!map || !seatNo) return;
    return run(async () => {
      const created = await createReservation({
        classroomId: map.classroom.id,
        date: map.date,
        startSection: map.startSection,
        endSection: map.endSection,
        seatNo,
      });
      selectedSeat.value = null;
      await Promise.all([
        loadReservations(),
        detail.value ? loadSeatMap(detail.value) : Promise.resolve(),
      ]);
      retry.value++;
      return created;
    }, `已预约 ${seatNo} 号座，请按时签到`);
  }

  function checkin(id: string) {
    return run(async () => {
      await checkinReservation(id);
      await Promise.all([
        loadReservations(),
        detail.value ? loadSeatMap(detail.value) : Promise.resolve(),
      ]);
    }, "签到成功");
  }

  function cancel(r: SeatReservationDTO) {
    if (
      !confirm(
        `确定取消 ${r.buildingName} ${r.roomNumber}（${r.seatNo} 号座）的预约并立即释放座位？`,
      )
    )
      return;
    return run(async () => {
      await cancelReservation(r.id);
      await Promise.all([
        loadReservations(),
        detail.value ? loadSeatMap(detail.value) : Promise.resolve(),
      ]);
      retry.value++;
    }, "预约已取消，座位已释放");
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

  function openMyReservations() {
    myDialog.value = true;
    void loadReservations();
  }

  return {
    f,
    defaults,
    minDate,
    maxDate,
    isDemo,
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
    reservations: displayReservations,
    activeReservations,
    reservationsLoading,
    myDialog,
    openMyReservations,
    seatMap,
    seatLoading,
    seatError,
    selectedSeat,
    occupiedSeatSet,
    submitReserve,
    checkin,
    cancel,
    formatShanghaiTime,
  };
}
