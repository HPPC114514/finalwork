import { ref, computed, watchEffect } from "vue";
import {
  request,
  pages,
  courses,
  readBook,
  type Account,
  type Config,
  type Preferences,
  type BookDTO,
} from "../models/api";
import { periods, ends, type Book, type Course } from "../models/data";

export const account = ref<Account>();
export const user = computed(() =>
  account.value?.isDemo ? "" : account.value?.username,
);
export const displayName = computed(
  () => account.value?.displayName || account.value?.username || "",
);
export const avatarUrl = computed(() => account.value?.avatarUrl || "");
export const ready = ref(false),
  failure = ref(""),
  generation = ref(0),
  roomsVersion = ref(0);
export const data = ref({
  dark: false,
  week: 1,
  grid: true,
  matrix: false,
  courses: [] as Course[],
  books: [] as Book[],
});
export const now = ref(new Date());
setInterval(() => (now.value = new Date()), 15000);
export const today = computed(() => now.value.getDay() || 7);
export const toast = ref(""),
  toastSeq = ref(0);
export const loginTrigger = ref(0);
let timer: number;
export function notify(s: string) {
  toast.value = s;
  toastSeq.value++;
  clearTimeout(timer);
  timer = window.setTimeout(() => (toast.value = ""), 2700);
}
export function requestLogin(tip?: string) {
  if (tip) notify(tip);
  loginTrigger.value++;
}
watchEffect(() =>
  document.documentElement.classList.toggle("dark", data.value.dark),
);
export function message(e: unknown) {
  return e instanceof Error && !(e instanceof TypeError)
    ? e.message
    : "请求失败，请检查网络后重试";
}
export async function syncData() {
  const me = account.value ?? (await request<Account>("/auth/me"));
  const [config, pref, rows] = await Promise.all([
    request<Config>("/config"),
    request<Preferences>("/preferences"),
    courses(),
  ]);
  const books = (await pages<BookDTO>("/books")).map((b) =>
    readBook(b, me.username),
  );
  periods.splice(0, periods.length, ...config.sections.map((s) => s.start));
  ends.splice(0, ends.length, ...config.sections.map((s) => s.end));
  document.documentElement.style.setProperty(
    "--sections",
    String(periods.length),
  );
  account.value = me;
  data.value = {
    courses: rows,
    books,
    dark: pref.theme === "dark",
    week: pref.currentWeek ?? config.currentWeek,
    grid: pref.booksView === "card",
    matrix: pref.classroomView === "matrix",
  };
}
export async function initialize() {
  ready.value = false;
  failure.value = "";
  try {
    account.value = await request<Account>("/auth/me");
    await syncData();
    generation.value++;
    ready.value = true;
  } catch (e) {
    failure.value = message(e);
  }
}
const pending = ref(false);
export async function run(action: () => Promise<unknown>, success = "") {
  if (pending.value) {
    notify("正在处理，请稍候");
    return false;
  }
  pending.value = true;
  try {
    const me = await request<Account>("/auth/me");
    if (me.id !== account.value?.id) {
      await initialize();
      throw Error("账号已变化，已重新加载，请确认后重试");
    }
    await action();
    if (success) notify(success);
    return true;
  } catch (e) {
    notify(message(e));
    return false;
  } finally {
    pending.value = false;
  }
}
export function save(
  patch: Partial<Pick<typeof data.value, "dark" | "week" | "grid" | "matrix">>,
  msg = "已保存",
) {
  return run(async () => {
    await request("/preferences", "PUT", {
      theme:
        patch.dark === undefined ? undefined : patch.dark ? "dark" : "light",
      currentWeek: patch.week,
      booksView:
        patch.grid === undefined ? undefined : patch.grid ? "card" : "list",
      classroomView:
        patch.matrix === undefined
          ? undefined
          : patch.matrix
            ? "matrix"
            : "list",
    });
    Object.assign(data.value, patch);
  }, msg);
}
export function backup() {
  return run(async () => {
    const payload = await request("/backup/export");
    const a = document.createElement("a");
    a.download = "校园生活通-" + (user.value || "演示") + ".json";
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(payload)], { type: "application/json" }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }, "已开始导出");
}
export async function restore(el: HTMLInputElement) {
  const file = el.files?.[0];
  el.value = "";
  if (!file) return;
  let payload;
  try {
    payload = JSON.parse(await file.text());
  } catch {
    return notify("导入失败，请选择有效的 JSON 备份");
  }
  if (payload?.version !== 1) return notify("仅支持服务端版本 1 备份");
  if (!confirm("导入将替换当前账号的所有个人数据，确定继续？")) return;
  await run(async () => {
    const { skipped } = await request<{
      skipped: { favorites: number; covers: number; avatars?: number };
    }>("/backup/import", "POST", payload);
    await initialize();
    const avatarNote =
      skipped.avatars && skipped.avatars > 0
        ? "、" + skipped.avatars + " 张头像"
        : "";
    notify(
      "导入成功，跳过 " +
        skipped.favorites +
        " 条收藏、" +
        skipped.covers +
        " 张封面" +
        avatarNote,
    );
  });
}
export function reset(empty: boolean) {
  if (
    confirm(
      "确定清空当前账号全部个人数据" +
        (empty ? "" : "并恢复示例") +
        "？原封面可能永久删除。",
    )
  )
    return run(async () => {
      await request("/backup/reset", "POST", {
        mode: empty ? "empty" : "sample",
      });
      await initialize();
    }, "重置成功");
}
export function validate(result: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}) {
  return Object.fromEntries(
    (result.error?.issues || []).map((i) => [
      i.path[0],
      i.message.includes("Invalid") ? "请输入有效的值" : i.message,
    ]),
  ) as Record<string, string>;
}
