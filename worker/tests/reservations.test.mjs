import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeReservationWindow,
  dateDiffDays,
  deriveReservationState,
  formatShanghaiHHMM,
  isValidDateString,
  parseShanghaiDateTimeMs,
  shanghaiToday,
  weekdayOfDate,
} from '../src/lib/reservation-time.ts';

test('东八区日期解析、校验与星期换算', () => {
  assert.equal(shanghaiToday(Date.parse('2026-12-30T16:30:00.000Z')), '2026-12-31');
  assert.equal(shanghaiToday(Date.parse('2026-12-30T15:59:59.000Z')), '2026-12-30');
  assert(isValidDateString('2026-12-31'));
  assert(!isValidDateString('2026-02-30'));
  assert(!isValidDateString('2026-13-01'));
  assert(!isValidDateString('2026/12/31'));
  assert.equal(dateDiffDays('2026-12-31', '2027-01-06'), 6);
  assert.equal(weekdayOfDate('2026-12-31'), 4); // 周四
  assert.equal(weekdayOfDate('2027-01-03'), 7); // 周日
});

test('提前预约与临场预约签到窗口计算', () => {
  // 提前预约：2026-12-31 08:00-09:40（北京时间），07:00 创建
  const earlyNow = parseShanghaiDateTimeMs('2026-12-31', '07:00');
  const early = computeReservationWindow('2026-12-31', '08:00', '09:40', earlyNow);
  assert.equal(early.ended, false);
  assert.equal(formatShanghaiHHMM(early.checkinOpenAt), '07:45');
  assert.equal(formatShanghaiHHMM(early.checkinDeadlineAt), '08:15');

  // 临场预约：08:30 创建
  const walkInNow = parseShanghaiDateTimeMs('2026-12-31', '08:30');
  const walkIn = computeReservationWindow('2026-12-31', '08:00', '09:40', walkInNow);
  assert.equal(walkIn.ended, false);
  assert.equal(formatShanghaiHHMM(walkIn.checkinOpenAt), '08:30');
  assert.equal(formatShanghaiHHMM(walkIn.checkinDeadlineAt), '08:45');

  // 接近结束时临场预约：截止时间不超过节次结束
  const nearEndNow = parseShanghaiDateTimeMs('2026-12-31', '09:35');
  const nearEnd = computeReservationWindow('2026-12-31', '08:00', '09:40', nearEndNow);
  assert.equal(nearEnd.ended, false);
  assert.equal(formatShanghaiHHMM(nearEnd.checkinDeadlineAt), '09:40');

  // 已结束
  const afterEnd = computeReservationWindow('2026-12-31', '08:00', '09:40', parseShanghaiDateTimeMs('2026-12-31', '09:40'));
  assert.equal(afterEnd.ended, true);
});

test('deriveReservationState 状态机判定', () => {
  const base = {
    status: 'pending',
    checkin_open_at: '2026-12-31T00:00:00.000Z',
    checkin_deadline_at: '2026-12-31T00:15:00.000Z',
    end_at: '2026-12-31T01:40:00.000Z',
  };
  assert.deepEqual(deriveReservationState(base, Date.parse('2026-12-30T23:55:00.000Z')), {
    displayStatus: 'pending',
    canCheckIn: false,
    canCancel: true,
  });
  assert.deepEqual(deriveReservationState(base, Date.parse('2026-12-31T00:05:00.000Z')), {
    displayStatus: 'pending',
    canCheckIn: true,
    canCancel: true,
  });
  assert.deepEqual(deriveReservationState(base, Date.parse('2026-12-31T00:15:00.000Z')), {
    displayStatus: 'expired',
    canCheckIn: false,
    canCancel: false,
  });
  assert.deepEqual(
    deriveReservationState({ ...base, status: 'checked_in' }, Date.parse('2026-12-31T00:30:00.000Z')),
    { displayStatus: 'checked_in', canCheckIn: false, canCancel: true },
  );
  assert.deepEqual(
    deriveReservationState({ ...base, status: 'checked_in' }, Date.parse('2026-12-31T01:40:00.000Z')),
    { displayStatus: 'completed', canCheckIn: false, canCancel: false },
  );
  assert.deepEqual(
    deriveReservationState({ ...base, status: 'cancelled' }, Date.parse('2026-12-31T00:05:00.000Z')),
    { displayStatus: 'cancelled', canCheckIn: false, canCancel: false },
  );
});
