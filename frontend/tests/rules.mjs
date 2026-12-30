import test from "node:test";
import assert from "node:assert/strict";
import { course, clash, active, periods, book } from "../src/models/data.ts";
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
