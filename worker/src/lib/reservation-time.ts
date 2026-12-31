export const MAX_RESERVE_DAYS_AHEAD = 6;
export const CHECKIN_EARLY_MINUTES = 15;
export const CHECKIN_GRACE_MINUTES = 15;

const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export type ReservationDisplayStatus = 'pending' | 'checked_in' | 'completed' | 'cancelled' | 'expired';

export function shanghaiToday(nowMs: number = Date.now()): string {
  const shifted = new Date(nowMs + SHANGHAI_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidDateString(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

function dateEpochMs(dateStr: string): number {
  const match = DATE_PATTERN.exec(dateStr);
  if (!match) return NaN;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function dateDiffDays(fromDate: string, toDate: string): number {
  return Math.round((dateEpochMs(toDate) - dateEpochMs(fromDate)) / DAY_MS);
}

export function weekdayOfDate(dateStr: string): number {
  const day = new Date(dateEpochMs(dateStr)).getUTCDay();
  return day === 0 ? 7 : day;
}

export function parseShanghaiDateTimeMs(dateStr: string, hhmm: string): number {
  if (!isValidDateString(dateStr) || !TIME_PATTERN.test(hhmm)) return NaN;
  return Date.parse(`${dateStr}T${hhmm}:00+08:00`);
}

export function formatShanghaiHHMM(isoStr: string): string {
  const ms = Date.parse(isoStr);
  if (!Number.isFinite(ms)) return '';
  const shifted = new Date(ms + SHANGHAI_OFFSET_MS);
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function computeReservationWindow(dateStr: string, slotStart: string, slotEnd: string, nowMs: number) {
  const startMs = parseShanghaiDateTimeMs(dateStr, slotStart);
  const endMs = parseShanghaiDateTimeMs(dateStr, slotEnd);
  const ended = !Number.isFinite(endMs) || nowMs >= endMs;

  const isBeforeStart = nowMs < startMs;
  const checkinOpenMs = isBeforeStart ? startMs - CHECKIN_EARLY_MINUTES * 60_000 : nowMs;
  const checkinDeadlineMs = Math.min(
    (isBeforeStart ? startMs : nowMs) + CHECKIN_GRACE_MINUTES * 60_000,
    endMs,
  );

  return {
    startAt: new Date(startMs).toISOString(),
    endAt: new Date(endMs).toISOString(),
    checkinOpenAt: new Date(checkinOpenMs).toISOString(),
    checkinDeadlineAt: new Date(checkinDeadlineMs).toISOString(),
    ended,
  };
}

export function deriveReservationState(
  row: { status: string; checkin_open_at: string; checkin_deadline_at: string; end_at: string },
  nowMs: number,
): { displayStatus: ReservationDisplayStatus; canCheckIn: boolean; canCancel: boolean } {
  const openMs = Date.parse(row.checkin_open_at);
  const deadlineMs = Date.parse(row.checkin_deadline_at);
  const endMs = Date.parse(row.end_at);

  if (row.status === 'cancelled') {
    return { displayStatus: 'cancelled', canCheckIn: false, canCancel: false };
  }
  if (row.status === 'expired' || (row.status === 'pending' && nowMs >= deadlineMs)) {
    return { displayStatus: 'expired', canCheckIn: false, canCancel: false };
  }
  if (row.status === 'checked_in') {
    if (nowMs >= endMs) {
      return { displayStatus: 'completed', canCheckIn: false, canCancel: false };
    }
    return { displayStatus: 'checked_in', canCheckIn: false, canCancel: true };
  }
  return {
    displayStatus: 'pending',
    canCheckIn: nowMs >= openMs && nowMs < deadlineMs,
    canCancel: nowMs < endMs,
  };
}
