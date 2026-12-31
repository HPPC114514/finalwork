import { z } from "zod";
const required = z.string().trim().min(1, "请填写此项");
const int = (max: number) => z.number().int().min(1).max(max);
export const periods: string[] = [];
export const ends: string[] = [];
export const days = Array.from("一二三四五六日", (d) => "周" + d);
export function minutes(s: string) {
  return +s.slice(0, 2) * 60 + +s.slice(3);
}
export const end = (n: number) => ends[n - 1];
export const rules = ["每周", "单周", "双周"] as const;
export const grades = ["全新", "九成新", "八成新", "七成及以下"] as const;
export const marketCategories = [
  { key: "book", label: "二手书", badge: "学 术 · 教 材" },
  { key: "digital", label: "数码电子", badge: "数 码 · 电 子" },
  { key: "daily", label: "生活日用", badge: "生 活 · 日 用" },
  { key: "sports", label: "运动户外", badge: "运 动 · 户 外" },
  { key: "other", label: "其他闲置", badge: "校 园 · 闲 置" },
] as const;
export type MarketCategory = (typeof marketCategories)[number]["key"];
export const marketCategoryValues = [
  "book",
  "digital",
  "daily",
  "sports",
  "other",
] as const;
export function categoryLabel(key?: string | null): string {
  return marketCategories.find((c) => c.key === key)?.label ?? "二手书";
}
export function categoryBadge(key?: string | null): string {
  return marketCategories.find((c) => c.key === key)?.badge ?? "学 术 · 教 材";
}
export const course = z
  .object({
    id: required,
    name: required,
    teacher: z.string().trim().max(50, "教师姓名最多 50 字"),
    place: z.string().trim(),
    day: int(7),
    start: z
      .number()
      .int()
      .positive()
      .refine((n) => n <= periods.length, "节次超出作息范围"),
    stop: z
      .number()
      .int()
      .positive()
      .refine((n) => n <= periods.length, "节次超出作息范围"),
    from: int(20),
    to: int(20),
    rule: z.enum(rules),
  })
  .refine((c) => c.stop >= c.start, {
    path: ["stop"],
    message: "结束节次不能早于开始节次",
  })
  .refine((c) => c.to >= c.from, {
    path: ["to"],
    message: "结束周不能早于开始周",
  })
  .refine((c) => c.from !== c.to || active(c, c.from), {
    path: ["rule"],
    message: "该周与单双周规则不符",
  });
export type Course = z.infer<typeof course>;
export function active(
  c: { from: number; to: number; rule: string },
  w: number,
): boolean {
  return (
    c.from <= w &&
    w <= c.to &&
    (c.rule === "每周" || c.rule === (w % 2 ? "单周" : "双周"))
  );
}
export function clash(a: Course, b: Course) {
  if (a.id === b.id || a.day !== b.day || a.start > b.stop || b.start > a.stop)
    return false;
  for (let i = Math.max(a.from, b.from); i <= Math.min(a.to, b.to); i++)
    if (active(a, i) && active(b, i)) return true;
  return false;
}
export const book = z.object({
  id: required,
  category: z.enum(marketCategoryValues).default("book"),
  name: required,
  author: z.string().trim(),
  subject: z.string().trim(),
  price: z
    .number()
    .nonnegative("售价不能为负数")
    .max(9999.99, "售价不能超过 9999.99"),
  grade: z.enum(grades),
  contact: required,
  description: z.string().trim(),
  cover: z.string(),
  coverKey: z.string().nullable(),
  sold: z.boolean(),
  hidden: z.boolean(),
  mine: z.boolean(),
  favorite: z.boolean(),
  publisher: z.string().optional(),
  publisherName: z.string().optional(),
  publisherAvatar: z.string().optional(),
});
export type Book = z.infer<typeof book>;
export const profile = z.object({
  displayName: z.string().trim().max(32, "显示名称最多 32 字"),
  bio: z.string().trim().max(160, "个性签名最多 160 字"),
  avatar: z.string(),
  avatarKey: z.string().nullable(),
  readmeMd: z.string().max(10000, "README.md 最多 10000 字"),
});
export type ProfileDraft = z.infer<typeof profile>;
export const uid = () => crypto.randomUUID();
export type Room = {
  id: string;
  buildingName: string;
  floor: number;
  roomNumber: string;
  capacity: number;
  hasSocket: boolean;
  distanceDorm: number;
  distanceLibrary: number;
  openTime: string;
  favorited: boolean;
  status: "free" | "occupied" | "closed" | null;
  reservedSeats?: number;
  availableSeats?: number;
};

const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function shanghaiToday(nowMs = Date.now()): string {
  const shifted = new Date(nowMs + SHANGHAI_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDays(dateStr: string, offset: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) + offset * DAY_MS);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export function weekdayOfDate(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 ? 7 : day;
}

export function formatShanghaiTime(isoStr: string): string {
  const ms = Date.parse(isoStr);
  if (!Number.isFinite(ms)) return "";
  const shifted = new Date(ms + SHANGHAI_OFFSET_MS);
  return `${String(shifted.getUTCHours()).padStart(2, "0")}:${String(shifted.getUTCMinutes()).padStart(2, "0")}`;
}
