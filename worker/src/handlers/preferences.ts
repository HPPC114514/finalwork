import { ok, readJsonBody } from '../lib/http';
import { mapPreferences, type Preferences, type PreferencesRow } from '../lib/records';
import type { Router } from '../lib/router';
import { readPreferencesInput } from '../lib/validators';

// 与 preferences 表的列默认值保持一致
export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'light',
  currentWeek: null,
  scheduleView: 'week',
  classroomView: 'list',
  booksView: 'card',
};

// 偏好字段与列名的对应关系：部分更新只写请求中出现的列
const PREFERENCE_COLUMNS: Record<keyof Preferences, string> = {
  theme: 'theme',
  currentWeek: 'current_week',
  scheduleView: 'schedule_view',
  classroomView: 'classroom_view',
  booksView: 'books_view',
};

async function loadPreferences(env: Env, userId: string): Promise<Preferences> {
  const row = await env.DB.prepare('SELECT * FROM preferences WHERE user_id = ?')
    .bind(userId)
    .first<PreferencesRow>();
  return row ? mapPreferences(row) : { ...DEFAULT_PREFERENCES };
}

export function registerPreferenceRoutes(router: Router): void {
  // 无记录时返回默认值，不写库
  router.get('/api/preferences', async ({ env, user }) => ok(await loadPreferences(env, user.id)));

  router.put('/api/preferences', async ({ request, env, user }) => {
    const patch = readPreferencesInput(await readJsonBody(request));
    const now = new Date().toISOString();
    const assignments: string[] = [];
    const binds: unknown[] = [];
    for (const field of Object.keys(PREFERENCE_COLUMNS) as (keyof Preferences)[]) {
      if (!Object.hasOwn(patch, field)) continue;
      assignments.push(`${PREFERENCE_COLUMNS[field]} = ?`);
      binds.push(patch[field]);
    }

    // 记录可能不存在：先按列默认值占位（已存在时不改动任何列），再只更新提交的列。
    // 两个语句在同一批次内执行，并发请求各自只写自己的列，不会互相覆盖。
    const statements: D1PreparedStatement[] = [
      env.DB.prepare(
        'INSERT INTO preferences (user_id, updated_at) VALUES (?, ?) ON CONFLICT(user_id) DO NOTHING',
      ).bind(user.id, now),
    ];
    if (assignments.length > 0) {
      statements.push(
        env.DB.prepare(`UPDATE preferences SET ${assignments.join(', ')}, updated_at = ? WHERE user_id = ?`).bind(
          ...binds,
          now,
          user.id,
        ),
      );
    }
    await env.DB.batch(statements);
    return ok(await loadPreferences(env, user.id));
  });
}
