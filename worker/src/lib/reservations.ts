// 按需实时释放超时未签到或已结束的预约占槽，避免依赖定时任务
export async function releaseExpiredReservations(env: Env, nowIso: string = new Date().toISOString()): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(
      `DELETE FROM seat_reservation_slots
       WHERE reservation_id IN (
         SELECT id FROM seat_reservations
         WHERE (status = 'pending' AND checkin_deadline_at <= ?)
            OR (status = 'checked_in' AND end_at <= ?)
       )`,
    ).bind(nowIso, nowIso),
    env.DB.prepare(
      `UPDATE seat_reservations
       SET status = 'expired', released_at = ?
       WHERE status = 'pending' AND checkin_deadline_at <= ?`,
    ).bind(nowIso, nowIso),
  ]);
}

export async function getReservedSeatCounts(
  env: Env,
  reserveDate: string,
  startSection: number,
  endSection: number,
): Promise<Map<string, number>> {
  const rows = await env.DB.prepare(
    `SELECT classroom_id, COUNT(DISTINCT seat_no) AS total
     FROM seat_reservation_slots
     WHERE reserve_date = ? AND section >= ? AND section <= ?
     GROUP BY classroom_id`,
  )
    .bind(reserveDate, startSection, endSection)
    .all<{ classroom_id: string; total: number }>();

  const counts = new Map<string, number>();
  for (const row of rows.results) {
    counts.set(row.classroom_id, row.total);
  }
  return counts;
}
