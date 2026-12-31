-- 自习室具体座位预约主表（保留完整历史与状态）
CREATE TABLE IF NOT EXISTS seat_reservations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  classroom_id TEXT NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
  reserve_date TEXT NOT NULL,
  start_section INTEGER NOT NULL,
  end_section INTEGER NOT NULL,
  seat_no INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  start_at TEXT NOT NULL,
  end_at TEXT NOT NULL,
  checkin_open_at TEXT NOT NULL,
  checkin_deadline_at TEXT NOT NULL,
  checked_in_at TEXT,
  cancelled_at TEXT,
  released_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_res_user_created ON seat_reservations(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_res_status_deadline ON seat_reservations(status, checkin_deadline_at);
CREATE INDEX IF NOT EXISTS idx_res_status_end ON seat_reservations(status, end_at);

-- 有效占槽表（每预约 1 节写 1 行；取消/超时释放/结束时删除，仅保留当前有效占用）
CREATE TABLE IF NOT EXISTS seat_reservation_slots (
  reservation_id TEXT NOT NULL REFERENCES seat_reservations(id) ON DELETE CASCADE,
  classroom_id TEXT NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
  reserve_date TEXT NOT NULL,
  section INTEGER NOT NULL,
  seat_no INTEGER NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE(classroom_id, reserve_date, section, seat_no),
  UNIQUE(user_id, reserve_date, section)
);
CREATE INDEX IF NOT EXISTS idx_res_slots_room_date ON seat_reservation_slots(classroom_id, reserve_date, section);
CREATE INDEX IF NOT EXISTS idx_res_slots_user_date ON seat_reservation_slots(user_id, reserve_date, section);
CREATE INDEX IF NOT EXISTS idx_res_slots_res ON seat_reservation_slots(reservation_id);
