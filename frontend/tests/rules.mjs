import test from "node:test";
import assert from "node:assert/strict";
import {
  course,
  clash,
  active,
  periods,
  book,
  profile,
  addDays,
  weekdayOfDate,
  formatShanghaiTime,
} from "../src/models/data.ts";
import { sanitizeUrl, markdownToHtml } from "../src/lib/markdown.ts";
import { request, pages } from "../src/models/http.ts";
periods.push(...Array(12).fill("08:00"));
const a = {
  id: "one",
  name: "课程",
  teacher: "",
  place: "",
  day: 1,
  start: 1,
  stop: 2,
  from: 1,
  to: 17,
  rule: "单周",
};
const b = { ...a, id: "other" };
test("单双周和交集端点", () => {
  assert(active(a, 1));
  assert(!active(a, 2));
  assert(!clash(a, { ...b, rule: "双周" }));
  assert(!clash(a, { ...b, from: 18 }));
  assert(clash(a, { ...b, start: a.stop, from: 17 }));
  assert(!clash(a, { ...b, start: a.stop + 1, stop: a.stop + 2 }));
  assert(!clash(a, a));
});
test("节次以服务端配置为准", () => {
  assert(course.safeParse({ ...a, stop: 12 }).success);
  assert(!course.safeParse({ ...a, stop: 13 }).success);
  assert(!course.safeParse({ ...a, start: 3 }).success);
});
test("价格与服务端范围一致", () => {
  for (const price of [-1, 10000, "1", true])
    assert(!book.shape.price.safeParse(price).success);
  assert(book.shape.price.safeParse(9999.99).success);
});
test("分页保留查询参数和会话，服务端校验失败时显示详情", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.credentials, "include");
    if (url === "/api/error")
      return Response.json(
        {
          data: null,
          error: {
            code: "VALIDATION_ERROR",
            message: "输入错误",
            details: [{ message: "无效价格" }],
          },
        },
        { status: 400 },
      );
    const params = new URL(url, "http://localhost").searchParams;
    assert.equal(params.get("onlyFree"), "false");
    return Response.json({
      error: null,
      data: { items: [Number(params.get("page"))], total: 2 },
    });
  });
  assert.deepEqual(await pages("/classrooms?onlyFree=false"), [1, 2]);
  await assert.rejects(request("/error"), /无效价格/);
});
test("个人主页字段长度校验", () => {
  assert(
    profile.safeParse({
      displayName: "测试昵称",
      bio: "一句话签名",
      avatar: "",
      avatarKey: null,
      readmeMd: "# Hello",
    }).success,
  );
  assert(
    !profile.safeParse({
      displayName: "a".repeat(33),
      bio: "",
      avatar: "",
      avatarKey: null,
      readmeMd: "",
    }).success,
  );
  assert(
    !profile.safeParse({
      displayName: "",
      bio: "b".repeat(161),
      avatar: "",
      avatarKey: null,
      readmeMd: "",
    }).success,
  );
  assert(
    !profile.safeParse({
      displayName: "",
      bio: "",
      avatar: "",
      avatarKey: null,
      readmeMd: "c".repeat(10001),
    }).success,
  );
});
test("Markdown URL 白名单与 GFM 解析", () => {
  assert.equal(sanitizeUrl("https://example.com", "link"), "https://example.com/");
  assert.equal(sanitizeUrl("mailto:hi@example.com", "link"), "mailto:hi@example.com");
  assert.equal(sanitizeUrl("#section", "link"), "#section");
  assert.equal(sanitizeUrl("/profile", "link"), "/profile");
  assert.equal(sanitizeUrl("javascript:alert(1)", "link"), null);
  assert.equal(sanitizeUrl("data:text/html,hi", "link"), null);
  assert.equal(sanitizeUrl("//evil.example/x", "link"), null);
  assert.equal(sanitizeUrl("/api/uploads/avatars/demo/a.png", "image"), "/api/uploads/avatars/demo/a.png");
  assert.equal(sanitizeUrl("data:image/svg+xml;base64,abc", "image"), null);
  const html = markdownToHtml("# 标题\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n- [x] done");
  assert(html.includes("<h1"));
  assert(html.includes("<table>"));
  assert(html.includes('type="checkbox"'));
});
test("二手市集分类默认值与合法枚举", () => {
  const base = {
    id: "m1",
    name: "降噪耳机",
    author: "",
    subject: "",
    price: 100,
    grade: "九成新",
    contact: "微信：test",
    description: "",
    cover: "",
    coverKey: null,
    sold: false,
    hidden: false,
    mine: true,
    favorite: false,
  };
  assert.equal(book.parse(base).category, "book");
  assert.equal(book.parse({ ...base, category: "digital" }).category, "digital");
  assert(!book.safeParse({ ...base, category: "invalid" }).success);
});
test("预约日期偏移、星期与东八区时间格式化", () => {
  assert.equal(addDays("2026-12-31", 6), "2027-01-06");
  assert.equal(weekdayOfDate("2026-12-31"), 4);
  assert.equal(weekdayOfDate("2027-01-03"), 7);
  assert.equal(formatShanghaiTime("2026-12-31T00:15:00.000Z"), "08:15");
});
