export interface CourseInput {
  name: string;
  teacher: string | null;
  location: string | null;
  weekday: number;
  startSection: number;
  endSection: number;
  startWeek: number;
  endWeek: number;
  parity: string;
}

export interface BookInput {
  category: string;
  title: string;
  author: string | null;
  courseName: string | null;
  price: number;
  condition: string;
  contact: string;
  description: string | null;
  coverKey: string | null;
}

export interface ProfileInput {
  displayName: string | null;
  bio: string | null;
  avatarKey: string | null;
  readmeMd: string | null;
}

export interface Preferences {
  theme: string;
  currentWeek: number | null;
  scheduleView: string;
  classroomView: string;
  booksView: string;
}

export interface CourseRow {
  id: string;
  user_id: string;
  name: string;
  teacher: string | null;
  location: string | null;
  weekday: number;
  start_section: number;
  end_section: number;
  start_week: number;
  end_week: number;
  parity: string;
  created_at: string;
  updated_at: string;
}

export interface BookRow {
  id: string;
  user_id: string;
  category?: string | null;
  title: string;
  author: string | null;
  course_name: string | null;
  price: number;
  condition: string;
  contact: string;
  description: string | null;
  cover_key: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  publisher?: string | null;
  publisher_name?: string | null;
  publisher_avatar_key?: string | null;
  favorited?: number;
}

export interface FavoriteRow {
  id: string;
  user_id: string;
  target_type: string;
  target_id: string;
  created_at: string;
}

export interface PreferencesRow {
  user_id: string;
  theme: string;
  current_week: number | null;
  schedule_view: string;
  classroom_view: string;
  books_view: string;
  updated_at: string;
}

export function countOf(result: D1Result): number {
  return (result.results[0] as { total: number }).total;
}

export function coverUrl(coverKey: string | null): string | null {
  return coverKey ? `/api/uploads/${coverKey}` : null;
}

export function mapCourse(row: CourseRow) {
  return {
    id: row.id,
    name: row.name,
    teacher: row.teacher,
    location: row.location,
    weekday: row.weekday,
    startSection: row.start_section,
    endSection: row.end_section,
    startWeek: row.start_week,
    endWeek: row.end_week,
    parity: row.parity,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapBook(row: BookRow) {
  return {
    id: row.id,
    category: row.category || 'book',
    title: row.title,
    author: row.author,
    courseName: row.course_name,
    price: row.price,
    condition: row.condition,
    contact: row.contact,
    description: row.description,
    coverKey: row.cover_key,
    coverUrl: coverUrl(row.cover_key),
    status: row.status,
    publisher: row.publisher ?? null,
    publisherName: row.publisher_name || row.publisher || null,
    publisherAvatarUrl: coverUrl(row.publisher_avatar_key ?? null),
    favorited: row.favorited === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapFavorite(row: FavoriteRow) {
  return {
    id: row.id,
    targetType: row.target_type,
    targetId: row.target_id,
    createdAt: row.created_at,
  };
}

export function mapPreferences(row: PreferencesRow): Preferences {
  return {
    theme: row.theme,
    currentWeek: row.current_week,
    scheduleView: row.schedule_view,
    classroomView: row.classroom_view,
    booksView: row.books_view,
  };
}

export function insertCourse(
  env: Env,
  userId: string,
  id: string,
  input: CourseInput,
  createdAt: string,
  updatedAt: string = createdAt,
): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO courses (id, user_id, name, teacher, location, weekday, start_section, end_section, start_week, end_week, parity, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    id,
    userId,
    input.name,
    input.teacher,
    input.location,
    input.weekday,
    input.startSection,
    input.endSection,
    input.startWeek,
    input.endWeek,
    input.parity,
    createdAt,
    updatedAt,
  );
}

export function insertBook(
  env: Env,
  userId: string,
  id: string,
  input: BookInput,
  status: string,
  createdAt: string,
  updatedAt: string = createdAt,
): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO books (id, user_id, category, title, author, course_name, price, condition, contact, description, cover_key, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    id,
    userId,
    input.category || 'book',
    input.title,
    input.author,
    input.courseName,
    input.price,
    input.condition,
    input.contact,
    input.description,
    input.coverKey,
    status,
    createdAt,
    updatedAt,
  );
}

export function upsertPreferences(
  env: Env,
  userId: string,
  preferences: Preferences,
  now: string,
): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO preferences (user_id, theme, current_week, schedule_view, classroom_view, books_view, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       theme = excluded.theme,
       current_week = excluded.current_week,
       schedule_view = excluded.schedule_view,
       classroom_view = excluded.classroom_view,
       books_view = excluded.books_view,
       updated_at = excluded.updated_at`,
  ).bind(
    userId,
    preferences.theme,
    preferences.currentWeek,
    preferences.scheduleView,
    preferences.classroomView,
    preferences.booksView,
    now,
  );
}
