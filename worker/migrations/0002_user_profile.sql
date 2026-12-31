-- 个人主页资料字段：保持 users.id 与 users.username 不可变，仅扩展展示字段
ALTER TABLE users ADD COLUMN display_name TEXT;
ALTER TABLE users ADD COLUMN bio TEXT;
ALTER TABLE users ADD COLUMN avatar_key TEXT;
ALTER TABLE users ADD COLUMN readme_md TEXT;
ALTER TABLE users ADD COLUMN profile_updated_at TEXT;

-- 为内置演示账号预置示例个人主页，便于开箱演示
UPDATE users
SET
  display_name = '校园生活通体验官',
  bio = '欢迎体验校园生活通！点击「编辑主页」自定义昵称、头像、个性签名与 README.md。',
  readme_md = '# 你好，我是校园生活通体验官 👋

这是一个支持 **GitHub 风格 Markdown（GFM）** 的公开个人主页。你可以用它介绍自己、展示常用书单，或者分享校园学习经验。

## 关于我

- 🎓 正在体验 **校园生活通**（课程表 / 自习室 / 二手书）
- 📚 喜欢整理高分笔记与干净的二手教材
- 💡 可以在这里写下你的研究方向、社团经历或联系方式

> 小提示：`@username` 是你的登录 ID，不可修改；显示名称、头像、个性签名与 `README.md` 都可以随时调整。

## 本学期状态

| 模块 | 状态 | 说明 |
|---|---|---|
| 课程表 | ✅ 已启用 | 支持单双周与冲突检测 |
| 自习室 | ✅ 已启用 | 支持筛选、排序与楼层矩阵 |
| 二手书 | ✅ 已启用 | 在售书目会自动展示在主页下方 |

## 近期计划

- [x] 上传一个喜欢的方形头像
- [x] 写一份有个性签名的 `README.md`
- [ ] 发布一本闲置教材到二手书信息板

```text
欢迎访问我的主页：/u/demo
```',
  profile_updated_at = datetime('now')
WHERE id = 'demo' AND display_name IS NULL AND readme_md IS NULL;
