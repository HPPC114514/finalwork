import { ref } from "vue";
import {
  request,
  type AdminBuilding,
  type AdminClassroom,
  type AdminClassroomInput,
  type AdminOverview,
  type AdminUser,
  type BookDTO,
  type Config,
} from "../models/api";
import { minutes } from "../models/data";
import { message, notify, roomsVersion, syncData } from "./store";

export type AdminTab = "overview" | "books" | "rooms" | "users";

const blankRoom = (buildingId = ""): AdminClassroomInput => ({
  buildingId,
  floor: 1,
  roomNumber: "",
  capacity: 60,
  openTime: "07:00-22:30",
  hasSocket: true,
  distanceDorm: 300,
  distanceLibrary: 200,
});

const enc = encodeURIComponent;

export function useAdmin() {
  const checking = ref(true);
  const configured = ref(true);
  const authenticated = ref(false);
  const loginError = ref("");
  const busy = ref(false);
  const tab = ref<AdminTab>("overview");

  const overview = ref<AdminOverview | null>(null);
  const configWeek = ref(1);
  const configSections = ref<Config["sections"]>([]);

  const books = ref<BookDTO[]>([]);
  const booksTotal = ref(0);
  const bookQuery = ref("");
  const bookCategory = ref("all");
  const bookStatus = ref("all");

  const buildings = ref<AdminBuilding[]>([]);
  const classrooms = ref<AdminClassroom[]>([]);
  const roomBuildingFilter = ref("");
  const roomQuery = ref("");
  const newBuildingName = ref("");
  const newBuildingSort = ref(0);

  const users = ref<AdminUser[]>([]);

  const roomDialog = ref(false);
  const editingRoomId = ref<string | null>(null);
  const roomError = ref("");
  const roomDraft = ref<AdminClassroomInput>(blankRoom());

  async function withBusy(
    action: () => Promise<void>,
    success = "",
    onError: (msg: string) => void = notify,
  ): Promise<boolean> {
    if (busy.value) return false;
    busy.value = true;
    try {
      await action();
      if (success) notify(success);
      return true;
    } catch (e) {
      onError(message(e));
      return false;
    } finally {
      busy.value = false;
    }
  }

  function applyConfig(next: Config) {
    configWeek.value = next.currentWeek;
    configSections.value = next.sections.map((s) => ({
      start: s.start,
      end: s.end,
    }));
  }

  async function loadOverview() {
    overview.value = await request<AdminOverview>("/admin/overview");
    applyConfig(overview.value.config);
  }

  async function loadBooks() {
    const search = new URLSearchParams({
      category: bookCategory.value,
      status: bookStatus.value,
      page: "1",
      pageSize: "100",
    });
    if (bookQuery.value.trim()) search.set("q", bookQuery.value.trim());
    const page = await request<{ items: BookDTO[]; total: number }>(
      "/admin/books?" + search,
    );
    books.value = page.items;
    booksTotal.value = page.total;
  }

  async function loadRooms() {
    const search = new URLSearchParams();
    if (roomBuildingFilter.value)
      search.set("buildingId", roomBuildingFilter.value);
    if (roomQuery.value.trim()) search.set("q", roomQuery.value.trim());
    const qs = search.toString();
    [buildings.value, classrooms.value] = await Promise.all([
      request<AdminBuilding[]>("/admin/buildings"),
      request<AdminClassroom[]>("/admin/classrooms" + (qs ? `?${qs}` : "")),
    ]);
  }

  async function loadUsers() {
    users.value = await request<AdminUser[]>("/admin/users");
  }

  async function loadAll() {
    await Promise.all([loadOverview(), loadBooks(), loadRooms(), loadUsers()]);
  }

  async function checkAuth() {
    checking.value = true;
    loginError.value = "";
    try {
      const state = await request<{
        configured: boolean;
        authenticated: boolean;
      }>("/admin/me");
      configured.value = state.configured;
      authenticated.value = state.authenticated;
      if (state.authenticated) await loadAll();
    } catch (e) {
      loginError.value = message(e);
    } finally {
      checking.value = false;
    }
  }

  function login(secret: string) {
    const trimmed = secret.trim();
    if (!trimmed) {
      loginError.value = "请输入管理员密钥";
      return Promise.resolve(false);
    }
    loginError.value = "";
    return withBusy(
      async () => {
        await request("/admin/login", "POST", { secret: trimmed });
        authenticated.value = true;
        await loadAll();
      },
      "已登录管理后台",
      (msg) => (loginError.value = msg),
    );
  }

  function logout() {
    return withBusy(async () => {
      await request("/admin/logout", "POST");
      authenticated.value = false;
      overview.value = null;
      books.value = [];
      buildings.value = [];
      classrooms.value = [];
      users.value = [];
    }, "已退出管理后台");
  }

  function addSection() {
    if (configSections.value.length >= 20) return notify("最多支持 20 节课");
    const last = configSections.value.at(-1);
    const prevEnd = last ? minutes(last.end.trim()) : NaN;
    if (!Number.isFinite(prevEnd) || prevEnd < 0) {
      configSections.value.push({ start: "08:00", end: "08:45" });
      return;
    }
    const fmt = (total: number) =>
      `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
    let startMin = prevEnd + 10;
    let endMin = startMin + 45;
    if (endMin > 23 * 60 + 59) {
      startMin = Math.min(prevEnd, 23 * 60 + 58);
      endMin = 23 * 60 + 59;
    }
    configSections.value.push({ start: fmt(startMin), end: fmt(endMin) });
  }

  function removeSection(index: number) {
    if (configSections.value.length <= 1) return notify("至少保留 1 节课");
    configSections.value.splice(index, 1);
  }

  function updateConfig(
    resPromise: () => Promise<{ config: Config; configCustomized: boolean }>,
    msg: string,
  ) {
    return withBusy(async () => {
      const res = await resPromise();
      if (overview.value) {
        overview.value.config = res.config;
        overview.value.configCustomized = res.configCustomized;
      }
      applyConfig(res.config);
      await syncData();
    }, msg);
  }

  const submitConfig = () =>
    updateConfig(
      () =>
        request("/admin/config", "PUT", {
          currentWeek: Number(configWeek.value),
          sections: configSections.value.map((s) => ({
            start: s.start.trim(),
            end: s.end.trim(),
          })),
        }),
      "学期配置已保存到 KV",
    );

  const restoreDefaultConfig = () => {
    if (!confirm("确定删除 KV 中的自定义作息并恢复默认值？")) return;
    return updateConfig(
      () => request("/admin/config", "DELETE"),
      "已恢复默认学期配置",
    );
  };

  const searchBooks = () => withBusy(loadBooks);

  const changeBookStatus = (
    id: string,
    status: "on_sale" | "sold" | "off_shelf",
  ) =>
    withBusy(async () => {
      await request(`/admin/books/${enc(id)}/status`, "PATCH", { status });
      await Promise.all([loadBooks(), loadOverview(), syncData()]);
    }, "书目状态已更新");

  const removeBook = (book: BookDTO) => {
    if (!confirm(`确定删除书目《${book.title}》？相关收藏与封面将一并移除。`))
      return;
    return withBusy(async () => {
      await request(`/admin/books/${enc(book.id)}`, "DELETE");
      await Promise.all([loadBooks(), loadOverview(), syncData()]);
    }, "书目已删除");
  };

  const addBuilding = () => {
    const name = newBuildingName.value.trim();
    if (!name) return notify("请输入教学楼名称");
    return withBusy(async () => {
      await request("/admin/buildings", "POST", {
        name,
        sortOrder: Number(newBuildingSort.value) || 0,
      });
      newBuildingName.value = "";
      newBuildingSort.value = 0;
      roomsVersion.value++;
      await Promise.all([loadRooms(), loadOverview()]);
    }, "教学楼已添加");
  };

  const removeBuilding = (b: AdminBuilding) => {
    if (b.classroomCount > 0) return notify("该教学楼下仍有教室，无法删除");
    if (!confirm(`确定删除教学楼“${b.name}”？`)) return;
    return withBusy(async () => {
      await request(`/admin/buildings/${enc(b.id)}`, "DELETE");
      if (roomBuildingFilter.value === b.id) roomBuildingFilter.value = "";
      roomsVersion.value++;
      await Promise.all([loadRooms(), loadOverview()]);
    }, "教学楼已删除");
  };

  const searchRooms = () => withBusy(loadRooms);

  function openNewRoom() {
    if (buildings.value.length === 0) return notify("请先添加教学楼");
    editingRoomId.value = null;
    roomError.value = "";
    roomDraft.value = blankRoom(
      roomBuildingFilter.value || buildings.value[0].id,
    );
    roomDialog.value = true;
  }

  function openEditRoom(room: AdminClassroom) {
    editingRoomId.value = room.id;
    roomError.value = "";
    roomDraft.value = {
      buildingId: room.buildingId,
      floor: room.floor,
      roomNumber: room.roomNumber,
      capacity: room.capacity,
      openTime: room.openTime,
      hasSocket: room.hasSocket,
      distanceDorm: room.distanceDorm,
      distanceLibrary: room.distanceLibrary,
    };
    roomDialog.value = true;
  }

  function submitRoom() {
    roomError.value = "";
    const payload: AdminClassroomInput = {
      buildingId: roomDraft.value.buildingId,
      floor: Number(roomDraft.value.floor),
      roomNumber: roomDraft.value.roomNumber.trim(),
      capacity: Number(roomDraft.value.capacity),
      openTime: roomDraft.value.openTime.trim(),
      hasSocket: Boolean(roomDraft.value.hasSocket),
      distanceDorm: Number(roomDraft.value.distanceDorm),
      distanceLibrary: Number(roomDraft.value.distanceLibrary),
    };
    if (!payload.roomNumber) {
      roomError.value = "请输入教室号";
      return;
    }
    const id = editingRoomId.value;
    return withBusy(
      async () => {
        await request(
          id ? `/admin/classrooms/${enc(id)}` : "/admin/classrooms",
          id ? "PUT" : "POST",
          payload,
        );
        roomDialog.value = false;
        roomsVersion.value++;
        await Promise.all([loadRooms(), loadOverview()]);
      },
      id ? "教室已更新" : "教室已添加",
      (msg) => (roomError.value = msg),
    );
  }

  const removeRoom = (room: AdminClassroom) => {
    if (!confirm(`确定删除教室 ${room.buildingName} ${room.roomNumber}？`))
      return;
    return withBusy(async () => {
      await request(`/admin/classrooms/${enc(room.id)}`, "DELETE");
      roomsVersion.value++;
      await Promise.all([loadRooms(), loadOverview()]);
    }, "教室已删除");
  };

  const resetDemo = (mode: "sample" | "empty") => {
    const label = mode === "sample" ? "恢复示例数据" : "清空全部数据";
    if (!confirm(`确定对内置演示账号执行“${label}”？公共教室不受影响。`))
      return;
    return withBusy(async () => {
      await request("/admin/demo/reset", "POST", { mode });
      await Promise.all([loadOverview(), loadBooks(), loadUsers(), syncData()]);
    }, `演示账号已${label}`);
  };

  const removeUser = (u: AdminUser) => {
    if (u.isDemo) return;
    if (
      !confirm(
        `确定删除用户“${u.username}”？该用户的会话、课程、书目、收藏和封面将被永久删除。`,
      )
    )
      return;
    return withBusy(async () => {
      await request(`/admin/users/${enc(u.id)}`, "DELETE");
      await Promise.all([loadUsers(), loadBooks(), loadOverview(), syncData()]);
    }, "用户已删除");
  };

  return {
    checking,
    configured,
    authenticated,
    loginError,
    busy,
    tab,
    overview,
    configWeek,
    configSections,
    books,
    booksTotal,
    bookQuery,
    bookCategory,
    bookStatus,
    buildings,
    classrooms,
    roomBuildingFilter,
    roomQuery,
    newBuildingName,
    newBuildingSort,
    users,
    roomDialog,
    editingRoomId,
    roomError,
    roomDraft,
    checkAuth,
    login,
    logout,
    addSection,
    removeSection,
    submitConfig,
    restoreDefaultConfig,
    searchBooks,
    changeBookStatus,
    removeBook,
    addBuilding,
    removeBuilding,
    searchRooms,
    openNewRoom,
    openEditRoom,
    submitRoom,
    removeRoom,
    resetDemo,
    removeUser,
  };
}
