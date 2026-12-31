import { tmpdir } from "node:os";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(10000);
  const errors = [];
  p.on("pageerror", (e) => {
    console.log(e);
    errors.push(e);
  });
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text());
  });
  p.on("dialog", (d) => d.accept());
  const click = async (t) => p.getByText(t, { exact: true }).first().click();
  const button = (t) =>
    p.getByRole("button", { name: t, exact: true }).first().click();
  const username = "qa-" + Date.now();
  await p.addInitScript((name) => {
    localStorage.setItem("campus.v1.data:", "{");
    localStorage.setItem("campus.auth:" + name, "null");
  }, username);
  await p.route(
    "**/api/config",
    (route) => route.fulfill({ status: 503, body: "offline" }),
    { times: 1 },
  );
  await p.goto(process.env.UI_URL || "http://127.0.0.1:5173/");
  await button("重试");
  await p.locator(".account").click();
  await click("创建新账号");
  await p.locator("dialog input").first().fill(username);
  await p.locator("dialog input").last().fill("example123");
  await button("注册");
  await p.locator(".account").getByText(username).waitFor();
  await p.locator(".hero").waitFor();
  for (const width of [1366, 390, 320, 820, 1024]) {
    await p.setViewportSize({ width, height: 850 });
    for (const t of ["课程表", "自习室", "二手市集", "主页"]) {
      await p.locator("nav").getByText(t).click();
      await p.waitForTimeout(120);
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        t + width,
      );
      if ([1366, 390].includes(width))
        await p.screenshot({ path: tmpdir() + "/campus" + t + width + ".png" });
    }
  }
  await p.setViewportSize({ width: 1366, height: 850 });
  await p.locator("nav").getByText("课程表").click();
  await click("添加课程");
  await click("保存课程");
  await p.getByText("请填写此项").first().waitFor();
  await button("关闭");
  await button("下一周");
  await button("本周");
  const nav = (t) => p.locator("nav").getByText(t).click();
  const fill = async (values) => {
    for (const [i, v] of values.entries())
      await p.locator("dialog input").nth(i).fill(v);
  };
  await click("添加课程");
  await fill(["测试课程", "教师", "A501"]);
  await p.locator("dialog select").first().selectOption({ label: "周六" });
  await click("保存课程");
  await p.getByText("测试课程").waitFor();
  await p.reload();
  await click("测试课程");
  await click("删除课程");
  await p.locator("dialog").waitFor({ state: "detached" });
  await nav("自习室");
  await button("收藏教室");
  await p.locator(".room:first-child .gold").waitFor();
  await button("楼层矩阵");
  await p.locator(".roomInfo").first().click();
  await p.locator("dialog .tag").first().waitFor();
  assert.equal(await p.locator("dialog .tag").count(), 12);
  await button("关闭");
  await nav("二手市集");
  await p.getByRole("tab", { name: "二手书" }).click();
  await click("发布书目");
  await fill(["测试书", "contact", "作者", "测试课", "10"]);
  await p.locator("textarea").fill("无笔记");
  await p.locator("input[type=file]").setInputFiles({
    name: "cover.png",
    mimeType: "image/png",
    buffer: await p.screenshot(),
  });
  await click("保存书目");
  await click("测试书");
  await p.locator("dialog img").first().waitFor();
  const visitor = await browser.newPage();
  await visitor.goto(p.url());
  await visitor.locator("nav").getByText("二手市集").click();
  await visitor.getByText("测试书", { exact: true }).first().click();
  await visitor.getByText("复制联系方式").waitFor();
  assert.equal(await visitor.locator("dialog").getByText("编辑").count(), 0);
  await visitor.close();
  await click("标记已售");
  await click("重新上架");
  await click("下架");
  await click("重新上架");
  await p.getByText("标记已售", { exact: true }).waitFor();
  await button("关闭");
  await p
    .locator(".book")
    .filter({ hasText: "测试书" })
    .first()
    .locator(".heart")
    .click();
  await p.locator(".heart .red").first().waitFor();
  await button("设置");
  const download = p.waitForEvent("download");
  await click("导出备份");
  const file = await (await download).path();
  await click("清空个人数据");
  await p.getByText("重置成功").waitFor();
  await p.locator("input[type=file]").setInputFiles(file);
  await p.getByText(/导入成功/).waitFor();
  await button("关闭");
  await click("测试书");
  await click("删除");
  await p.locator("dialog").waitFor({ state: "detached" });
  await button("切换主题");
  await p.locator("html.dark").waitFor();
  await p.locator(".account").click();
  await click("退出登录");
  await p.locator(".account").getByText("演示账号").waitFor();
  await p.locator(".account").click();
  await fill([username, "example123"]);
  await button("登录");
  await p.locator(".account").getByText(username).waitFor();
  await p.locator("html.dark").waitFor();
  await p.setViewportSize({ width: 390, height: 800 });
  await nav("二手市集");
  await click("筛选");
  await p.locator("dialog input[type=checkbox]").check();
  await click("查看 0 条结果");
  assert.equal(await p.locator(".book").count(), 0);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
