import { ref } from "vue";
import type { BookDTO } from "../models/api";
import {
  adminLogin,
  adminLogout,
  createAdminBuilding,
  createAdminClassroom,
  deleteAdminBook,
  deleteAdminBuilding,
  deleteAdminClassroom,
  deleteAdminUser,
  fetchAdminBooks,
  fetchAdminBuildings,
  fetchAdminClassrooms,
  fetchAdminMe,
  fetchAdminOverview,
  fetchAdminUsers,
  resetAdminConfig,
  resetAdminDemo,
  saveAdminConfig,
  updateAdminBookStatus,
  updateAdminClassroom,
  type AdminBuilding,
  type AdminClassroom,
  type AdminClassroomInput,
  type AdminOverview,
  type AdminSection,
  type AdminUser,
} from "../models/admin";
import { message, notify, roomsVersion, syncData } from "./store";

export type AdminTab = "overview" | "books" | "rooms" | "users";

export function useAdmin() {
  const checking = ref(true);
  const configured = ref(true);
  const authenticated = ref(false);
  const loginError = ref("");
  const busy = ref(false);
  const tab = ref<AdminTab>("overview");

  const overview = ref<AdminOverview | null>(null);
  const configWeek = ref(1);
  const configSections = ref<AdminSection[]>([]);

  const books = ref<BookDTO[]>([]);
  const booksTotal = ref(0);
  const bookQuery = ref("");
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
  const roomDraft = ref<AdminClassroomInput>({
    buildingId: "",
    floor: 1,
    roomNumber: "",
    capacity: 60,
    openTime: "07:00-22:30",
    hasSocket: true,
    distanceDorm: 300,
    distanceLibrary: 200,
  });

  async function withBusy(action: () => Promise<void>, success = "") {
    if (busy.value) return;
    busy.value = true;
    try {
      await action();
      if (success) notify(success);
    } catch (e) {
      notify(message(e));
    } finally {
      busy.value = false;
    }
  }

  function applyConfig(next: AdminOverview["config"]) {
    configWeek.value = next.currentWeek;
    configSections.value = next.sections.map((s) => ({
      start: s.start,
      end: s.end,
    }));
  }

  async function loadOverview() {
    const data = await fetchAdminOverview();
    overview.value = data;
    applyConfig(data.config);
  }

  async function loadBooks() {
    const page = await fetchAdminBooks({
      q: bookQuery.value,
      status: bookStatus.value,
      page: 1,
      pageSize: 100,
    });
    books.value = page.items;
    booksTotal.value = page.total;
  }

  async function loadRooms() {
    const [bList, cList] = await Promise.all([
      fetchAdminBuildings(),
      fetchAdminClassrooms({
        buildingId: roomBuildingFilter.value || undefined,
        q: roomQuery.value || undefined,
      }),
    ]);
    buildings.value = bList;
    classrooms.value = cList;
  }

  async function loadUsers() {
    users.value = await fetchAdminUsers();
  }

  async function loadAll() {
    await Promise.all([loadOverview(), loadBooks(), loadRooms(), loadUsers()]);
  }

  async function checkAuth() {
    checking.value = true;
    loginError.value = "";
    try {
      const state = await fetchAdminMe();
      configured.value = state.configured;
      authenticated.value = state.authenticated;
      if (state.authenticated) {
        await loadAll();
      }
    } catch (e) {
      loginError.value = message(e);
    } finally {
      checking.value = false;
    }
  }

  async function login(secret: string) {
    const trimmed = secret.trim();
    if (!trimmed) {
      loginError.value = "请输入管理员密钥";
      return false;
    }
    busy.value = true;
    loginError.value = "";
    try {
      await adminLogin(trimmed);
      authenticated.value = true;
      await loadAll();
      notify("已登录管理后台");
      return true;
    } catch (e) {
      loginError.value = message(e);
      return false;
    } finally {
      busy.value = false;
    }
  }

  async function logout() {
    await withBusy(async () => {
      await adminLogout();
      authenticated.value = false;
      overview.value = null;
      books.value = [];
      buildings.value = [];
      classrooms.value = [];
      users.value = [];
    }, "已退出管理后台");
  }

  function addSection() {
    if (configSections.value.length >= 20) {
      notify("最多支持 20 节课");
      return;
    }
    const last = configSections.value[configSections.value.length - 1];
    const fmt = (total: number) =>
      `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
    const match = last ? /^(\d{2}):(\d{2})$/.exec(last.end.trim()) : null;
    if (!match) {
      configSections.value.push({ start: "08:00", end: "08:45" });
      return;
    }
    const prevEnd = Number(match[1]) * 60 + Number(match[2]);
    let startMin = prevEnd + 10;
    let endMin = startMin + 45;
    if (endMin > 23 * 60 + 59) {
      startMin = Math.min(prevEnd, 23 * 60 + 58);
      endMin = 23 * 60 + 59;
    }
    configSections.value.push({
      start: fmt(startMin),
      end: fmt(endMin),
    });
  }

  function removeSection(index: number) {
    if (configSections.value.length <= 1) {
      notify("至少保留 1 节课");
      return;
    }
    configSections.value.splice(index, 1);
  }

  async function submitConfig() {
    await withBusy(async () => {
      const res = await saveAdminConfig({
        currentWeek: Number(configWeek.value),
        sections: configSections.value.map((s) => ({
          start: s.start.trim(),
          end: s.end.trim(),
        })),
      });
      if (overview.value) {
        overview.value.config = res.config;
        overview.value.configCustomized = res.configCustomized;
      }
      applyConfig(res.config);
      await syncData();
    }, "学期配置已保存到 KV");
  }

  async function restoreDefaultConfig() {
    if (!confirm("确定删除 KV 中的自定义作息并恢复默认值？")) return;
    await withBusy(async () => {
      const res = await resetAdminConfig();
      if (overview.value) {
        overview.value.config = res.config;
        overview.value.configCustomized = res.configCustomized;
      }
      applyConfig(res.config);
      await syncData();
    }, "已恢复默认学期配置");
  }

  async function searchBooks() {
    await withBusy(loadBooks);
  }

  async function changeBookStatus(
    id: string,
    status: "on_sale" | "sold" | "off_shelf",
  ) {
    await withBusy(async () => {
      await updateAdminBookStatus(id, status);
      await Promise.all([loadBooks(), loadOverview(), syncData()]);
    }, "书目状态已更新");
  }

  async function removeBook(book: BookDTO) {
    if (!confirm(`确定删除书目《${book.title}》？相关收藏与封面将一并移除。`)) {
      return;
    }
    await withBusy(async () => {
      await deleteAdminBook(book.id);
      await Promise.all([loadBooks(), loadOverview(), syncData()]);
    }, "书目已删除");
  }

  async function addBuilding() {
    const name = newBuildingName.value.trim();
    if (!name) {
      notify("请输入教学楼名称");
      return;
    }
    await withBusy(async () => {
      await createAdminBuilding(name, Number(newBuildingSort.value) || 0);
      newBuildingName.value = "";
      newBuildingSort.value = 0;
      roomsVersion.value++;
      await Promise.all([loadRooms(), loadOverview()]);
    }, "教学楼已添加");
  }

  async function removeBuilding(b: AdminBuilding) {
    if (b.classroomCount > 0) {
      notify("该教学楼下仍有教室，无法删除");
      return;
    }
    if (!confirm(`确定删除教学楼“${b.name}”？`)) return;
    await withBusy(async () => {
      await deleteAdminBuilding(b.id);
      if (roomBuildingFilter.value === b.id) roomBuildingFilter.value = "";
      roomsVersion.value++;
      await Promise.all([loadRooms(), loadOverview()]);
    }, "教学楼已删除");
  }

  async function searchRooms() {
    await withBusy(loadRooms);
  }

  function openNewRoom() {
    if (buildings.value.length === 0) {
      notify("请先添加教学楼");
      return;
    }
    editingRoomId.value = null;
    roomError.value = "";
    roomDraft.value = {
      buildingId: roomBuildingFilter.value || buildings.value[0].id,
      floor: 1,
      roomNumber: "",
      capacity: 60,
      openTime: "07:00-22:30",
      hasSocket: true,
      distanceDorm: 300,
      distanceLibrary: 200,
    };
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

  async function submitRoom() {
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
    busy.value = true;
    try {
      if (editingRoomId.value) {
        await updateAdminClassroom(editingRoomId.value, payload);
      } else {
        await createAdminClassroom(payload);
      }
      roomDialog.value = false;
      roomsVersion.value++;
      await Promise.all([loadRooms(), loadOverview()]);
      notify(editingRoomId.value ? "教室已更新" : "教室已添加");
    } catch (e) {
      roomError.value = message(e);
    } finally {
      busy.value = false;
    }
  }

  async function removeRoom(room: AdminClassroom) {
    if (!confirm(`确定删除教室 ${room.buildingName} ${room.roomNumber}？`)) {
      return;
    }
    await withBusy(async () => {
      await deleteAdminClassroom(room.id);
      roomsVersion.value++;
      await Promise.all([loadRooms(), loadOverview()]);
    }, "教室已删除");
  }

  async function resetDemo(mode: "sample" | "empty") {
    const label = mode === "sample" ? "恢复示例数据" : "清空全部数据";
    if (!confirm(`确定对内置演示账号执行“${label}”？公共教室不受影响。`)) {
      return;
    }
    await withBusy(async () => {
      await resetAdminDemo(mode);
      await Promise.all([loadOverview(), loadBooks(), loadUsers(), syncData()]);
    }, `演示账号已${label}`);
  }

  async function removeUser(u: AdminUser) {
    if (u.isDemo) return;
    if (
      !confirm(
        `确定删除用户“${u.username}”？该用户的会话、课程、书目、收藏和封面将被永久删除。`,
      )
    ) {
      return;
    }
    await withBusy(async () => {
      await deleteAdminUser(u.id);
      await Promise.all([loadUsers(), loadBooks(), loadOverview(), syncData()]);
    }, "用户已删除");
  }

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
