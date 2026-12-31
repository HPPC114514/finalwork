import { type Issue, readEnum, readInt, readNumber, readString, throwIfIssues } from './http';
import type { BookInput, CourseInput, Preferences, ProfileInput } from './records';

export const PARITY = ['every', 'odd', 'even'] as const;
export const CONDITIONS = ['全新', '九成新', '八成新', '七成及以下'] as const;
export const MARKET_CATEGORIES = ['book', 'digital', 'daily', 'sports', 'other'] as const;
export type MarketCategory = (typeof MARKET_CATEGORIES)[number];
export const BOOK_STATUSES = ['on_sale', 'sold', 'off_shelf'] as const;
export const TARGET_TYPES = ['classroom', 'book'] as const;
export const THEMES = ['light', 'dark'] as const;
export const SCHEDULE_VIEWS = ['week', 'day'] as const;
export const CLASSROOM_VIEWS = ['list', 'matrix'] as const;
export const BOOKS_VIEWS = ['card', 'list'] as const;
export const COVER_KEY_PATTERN = /^covers\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9-]+\.(jpg|png|webp)$/;
export const AVATAR_KEY_PATTERN = /^avatars\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9-]+\.(jpg|png|webp)$/;
export const UPLOAD_KEY_PATTERN = /^(covers|avatars)\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9-]+\.(jpg|png|webp)$/;
export const MAX_PROFILE_DISPLAY_NAME = 32;
export const MAX_PROFILE_BIO = 160;
export const MAX_PROFILE_README = 10000;
// 售价上限：保证按分归一化（price * 100）不会溢出为非有限值
export const MAX_BOOK_PRICE = 9999.99;

export function readCourseInput(body: Record<string, unknown>, maxSection: number): CourseInput {
  const issues: Issue[] = [];
  const name = readString(body, 'name', issues, { required: true, max: 100, label: '课程名' });
  const teacher = readString(body, 'teacher', issues, { max: 50, label: '授课教师' });
  const location = readString(body, 'location', issues, { max: 100, label: '上课地点' });
  const weekday = readInt(body, 'weekday', issues, { required: true, min: 1, max: 7, label: '星期' });
  const startSection = readInt(body, 'startSection', issues, {
    required: true,
    min: 1,
    max: maxSection,
    label: '起始节次',
  });
  const endSection = readInt(body, 'endSection', issues, {
    required: true,
    min: 1,
    max: maxSection,
    label: '结束节次',
  });
  const startWeek = readInt(body, 'startWeek', issues, { required: true, min: 1, max: 20, label: '起始周' });
  const endWeek = readInt(body, 'endWeek', issues, { required: true, min: 1, max: 20, label: '结束周' });
  const parity = readEnum(body, 'parity', issues, PARITY, { required: true, label: '单双周规则' });

  if (startSection !== null && endSection !== null && startSection > endSection) {
    issues.push({ field: 'endSection', message: '结束节次不能小于起始节次' });
  }
  if (startWeek !== null && endWeek !== null && startWeek > endWeek) {
    issues.push({ field: 'endWeek', message: '结束周不能小于起始周' });
  }
  throwIfIssues(issues);

  return {
    name: name as string,
    teacher,
    location,
    weekday: weekday as number,
    startSection: startSection as number,
    endSection: endSection as number,
    startWeek: startWeek as number,
    endWeek: endWeek as number,
    parity: parity as string,
  };
}

export function readBookInput(body: Record<string, unknown>): BookInput {
  const issues: Issue[] = [];
  const rawCategory = body.category;
  let category: MarketCategory = 'book';
  if (rawCategory !== undefined && rawCategory !== null && rawCategory !== '') {
    if (typeof rawCategory !== 'string' || !(MARKET_CATEGORIES as readonly string[]).includes(rawCategory)) {
      issues.push({ field: 'category', message: `分类只能是 ${MARKET_CATEGORIES.join(' / ')} 之一` });
    } else {
      category = rawCategory as MarketCategory;
    }
  }
  const title = readString(body, 'title', issues, {
    required: true,
    max: 100,
    label: category === 'book' ? '书名' : '物品名称',
  });
  const author = readString(body, 'author', issues, { max: 100, label: '作者' });
  const courseName = readString(body, 'courseName', issues, { max: 100, label: '对应课程' });
  const price = readNumber(body, 'price', issues, { required: true, min: 0, max: MAX_BOOK_PRICE, label: '售价' });
  const condition = readEnum(body, 'condition', issues, CONDITIONS, { required: true, label: '成色' });
  const contact = readString(body, 'contact', issues, { required: true, max: 100, label: '联系方式' });
  const description = readString(body, 'description', issues, {
    max: 1000,
    label: category === 'book' ? '书况描述' : '物品描述',
  });
  const coverKey = readString(body, 'coverKey', issues, { max: 200, label: '封面图' });

  if (coverKey !== null && !COVER_KEY_PATTERN.test(coverKey)) {
    issues.push({ field: 'coverKey', message: '封面图标识不合法' });
  }
  throwIfIssues(issues);

  return {
    category,
    title: title as string,
    author: category === 'book' ? author : null,
    courseName: category === 'book' ? courseName : null,
    price: Math.round((price as number) * 100) / 100,
    condition: condition as string,
    contact: contact as string,
    description,
    coverKey,
  };
}

// 偏好为部分更新：只校验请求体中出现的字段；currentWeek 显式传 null 表示清除手动覆盖值
export function readPreferencesInput(body: Record<string, unknown>): Partial<Preferences> {
  const issues: Issue[] = [];
  const patch: Partial<Preferences> = {};

  if ('theme' in body) {
    const theme = readEnum(body, 'theme', issues, THEMES, { required: true, label: '主题' });
    if (theme !== null) patch.theme = theme;
  }
  if ('currentWeek' in body) {
    if (body.currentWeek === null) {
      patch.currentWeek = null;
    } else {
      const currentWeek = readInt(body, 'currentWeek', issues, {
        required: true,
        min: 1,
        max: 20,
        label: '当前周次',
      });
      if (currentWeek !== null) patch.currentWeek = currentWeek;
    }
  }
  if ('scheduleView' in body) {
    const scheduleView = readEnum(body, 'scheduleView', issues, SCHEDULE_VIEWS, { required: true, label: '课表视图' });
    if (scheduleView !== null) patch.scheduleView = scheduleView;
  }
  if ('classroomView' in body) {
    const classroomView = readEnum(body, 'classroomView', issues, CLASSROOM_VIEWS, {
      required: true,
      label: '自习室视图',
    });
    if (classroomView !== null) patch.classroomView = classroomView;
  }
  if ('booksView' in body) {
    const booksView = readEnum(body, 'booksView', issues, BOOKS_VIEWS, { required: true, label: '二手书视图' });
    if (booksView !== null) patch.booksView = booksView;
  }

  throwIfIssues(issues);
  return patch;
}

export function readProfileInput(body: Record<string, unknown>): ProfileInput {
  const issues: Issue[] = [];
  const displayName = readString(body, 'displayName', issues, {
    max: MAX_PROFILE_DISPLAY_NAME,
    label: '显示名称',
  });
  const bio = readString(body, 'bio', issues, { max: MAX_PROFILE_BIO, label: '个性签名' });
  const avatarKey = readString(body, 'avatarKey', issues, { max: 200, label: '头像' });
  if (avatarKey !== null && !AVATAR_KEY_PATTERN.test(avatarKey)) {
    issues.push({ field: 'avatarKey', message: '头像标识不合法' });
  }

  let readmeMd: string | null = null;
  const rawReadme = body.readmeMd;
  if (rawReadme !== undefined && rawReadme !== null) {
    if (typeof rawReadme !== 'string') {
      issues.push({ field: 'readmeMd', message: 'README.md 必须是字符串' });
    } else {
      // 保留 Markdown 内部缩进，仅统一换行符
      const normalized = rawReadme.replace(/\r\n/g, '\n');
      if (normalized.trim() === '') {
        readmeMd = null;
      } else if (normalized.length > MAX_PROFILE_README) {
        issues.push({ field: 'readmeMd', message: `README.md 不能超过 ${MAX_PROFILE_README} 个字符` });
      } else {
        readmeMd = normalized;
      }
    }
  }

  throwIfIssues(issues);
  return { displayName, bio, avatarKey, readmeMd };
}
