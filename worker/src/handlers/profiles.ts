import type { User } from '../lib/auth';
import { ApiError, ok, readJsonBody } from '../lib/http';
import { type BookRow, coverUrl, mapBook } from '../lib/records';
import type { Router } from '../lib/router';
import { readProfileInput } from '../lib/validators';
import { ensureUserSeeded } from '../seed';
import { deleteCover } from './uploads';

export const DEFAULT_DEMO_PROFILE = {
  displayName: '校园生活通体验官',
  bio: '欢迎体验校园生活通！点击「编辑主页」自定义昵称、头像、个性签名与 README.md。',
  readmeMd: `# 你好，我是校园生活通体验官 👋

这是一个支持 **GitHub 风格 Markdown（GFM）** 的公开个人主页。你可以用它介绍自己、展示常用书单，或者分享校园学习经验。

## 关于我

- 🎓 正在体验 **校园生活通**（课程表 / 自习室 / 二手市集）
- 📚 喜欢整理高分笔记与干净的二手教材
- 💡 可以在这里写下你的研究方向、社团经历或联系方式

> 小提示：\`@username\` 是你的登录 ID，不可修改；显示名称、头像、个性签名与 \`README.md\` 都可以随时调整。

## 本学期状态

| 模块 | 状态 | 说明 |
|---|---|---|
| 课程表 | ✅ 已启用 | 支持单双周与冲突检测 |
| 自习室 | ✅ 已启用 | 支持筛选、排序与楼层矩阵 |
| 二手市集 | ✅ 已启用 | 二手书与闲置物品会在主页下方展示，支持实时私聊 |

## 近期计划

- [x] 上传一个喜欢的方形头像
- [x] 写一份有个性签名的 \`README.md\`
- [ ] 发布一件闲置物品或二手教材到二手市集

\`\`\`text
欢迎访问我的主页：/u/demo
\`\`\``,
};

interface ProfileRow {
  id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  avatar_key: string | null;
  readme_md: string | null;
  is_demo: number;
  seeded: number;
  created_at: string;
  profile_updated_at: string | null;
}

const PROFILE_COLUMNS =
  'id, username, display_name, bio, avatar_key, readme_md, is_demo, seeded, created_at, profile_updated_at';

async function assertAvatar(env: Env, avatarKey: string | null, userId: string): Promise<void> {
  if (avatarKey === null) return;
  if (!avatarKey.startsWith(`avatars/${userId}/`)) {
    throw new ApiError(400, 'VALIDATION_ERROR', '提交的数据未通过校验', [
      { field: 'avatarKey', message: '头像不属于当前账号' },
    ]);
  }
  const object = await env.BUCKET.head(avatarKey);
  if (!object) {
    throw new ApiError(400, 'VALIDATION_ERROR', '提交的数据未通过校验', [
      { field: 'avatarKey', message: '头像不存在，请重新上传' },
    ]);
  }
}

async function buildProfileResponse(env: Env, row: ProfileRow, viewer: User) {
  const isOwner = row.id === viewer.id;
  if (isOwner || row.is_demo === 1) {
    await ensureUserSeeded(env, {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      avatarKey: row.avatar_key,
      isDemo: row.is_demo === 1,
      seeded: row.seeded === 1,
    });
  }

  const [statsRow, books] = await Promise.all([
    env.DB.prepare(
      `SELECT
        SUM(CASE WHEN status = 'on_sale' THEN 1 ELSE 0 END) AS on_sale_count,
        SUM(CASE WHEN status = 'sold' THEN 1 ELSE 0 END) AS sold_count
       FROM books
       WHERE user_id = ?`,
    )
      .bind(row.id)
      .first<{ on_sale_count: number | null; sold_count: number | null }>(),
    env.DB.prepare(
      `SELECT b.*, u.username AS publisher, u.display_name AS publisher_name,
        u.avatar_key AS publisher_avatar_key,
        CASE WHEN f.id IS NOT NULL THEN 1 ELSE 0 END AS favorited
       FROM books b
       JOIN users u ON u.id = b.user_id
       LEFT JOIN favorites f ON f.user_id = ? AND f.target_type = 'book' AND f.target_id = b.id
       WHERE b.user_id = ? AND b.status = 'on_sale'
       ORDER BY b.created_at DESC
       LIMIT 24`,
    )
      .bind(viewer.id, row.id)
      .all<BookRow>(),
  ]);

  return {
    username: row.username,
    displayName: row.display_name,
    bio: row.bio,
    avatarUrl: coverUrl(row.avatar_key),
    ...(isOwner ? { avatarKey: row.avatar_key } : {}),
    readmeMd: row.readme_md,
    isDemo: row.is_demo === 1,
    isOwner,
    createdAt: row.created_at,
    updatedAt: row.profile_updated_at,
    stats: {
      onSaleBooks: statsRow?.on_sale_count ?? 0,
      soldBooks: statsRow?.sold_count ?? 0,
    },
    books: books.results.map(mapBook),
  };
}

export function registerProfileRoutes(router: Router): void {
  router.get('/api/profile', async ({ env, user }) => {
    const row = await env.DB.prepare(`SELECT ${PROFILE_COLUMNS} FROM users WHERE id = ?`)
      .bind(user.id)
      .first<ProfileRow>();
    if (!row) throw new ApiError(404, 'NOT_FOUND', '用户不存在');
    return ok(await buildProfileResponse(env, row, user));
  });

  router.get('/api/profiles/:username', async ({ env, params, user }) => {
    const row = await env.DB.prepare(`SELECT ${PROFILE_COLUMNS} FROM users WHERE username = ?`)
      .bind(params.username)
      .first<ProfileRow>();
    if (!row) throw new ApiError(404, 'NOT_FOUND', '用户不存在');
    return ok(await buildProfileResponse(env, row, user));
  });

  router.put('/api/profile', async ({ request, env, user }) => {
    const input = readProfileInput(await readJsonBody(request));
    await assertAvatar(env, input.avatarKey, user.id);

    const existing = await env.DB.prepare('SELECT avatar_key FROM users WHERE id = ?')
      .bind(user.id)
      .first<{ avatar_key: string | null }>();
    if (!existing) throw new ApiError(404, 'NOT_FOUND', '用户不存在');

    const now = new Date().toISOString();
    await env.DB.prepare(
      `UPDATE users
       SET display_name = ?, bio = ?, avatar_key = ?, readme_md = ?, profile_updated_at = ?
       WHERE id = ?`,
    )
      .bind(input.displayName, input.bio, input.avatarKey, input.readmeMd, now, user.id)
      .run();

    if (existing.avatar_key && existing.avatar_key !== input.avatarKey) {
      await deleteCover(env, existing.avatar_key);
    }

    const updated = await env.DB.prepare(`SELECT ${PROFILE_COLUMNS} FROM users WHERE id = ?`)
      .bind(user.id)
      .first<ProfileRow>();
    if (!updated) throw new ApiError(404, 'NOT_FOUND', '用户不存在');
    return ok(await buildProfileResponse(env, updated, user));
  });
}
