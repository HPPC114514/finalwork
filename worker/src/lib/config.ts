export interface SectionTime {
  section: number;
  start: string;
  end: string;
}

export interface SemesterConfig {
  currentWeek: number;
  sections: SectionTime[];
}

export const CONFIG_KEY = 'semester:config';

// 默认作息时间表为占位值，按教务实际作息在 KV 中写入 semester:config 后生效
const DEFAULT_SECTIONS: SectionTime[] = [
  { section: 1, start: '08:00', end: '08:45' },
  { section: 2, start: '08:55', end: '09:40' },
  { section: 3, start: '10:00', end: '10:45' },
  { section: 4, start: '10:55', end: '11:40' },
  { section: 5, start: '14:00', end: '14:45' },
  { section: 6, start: '14:55', end: '15:40' },
  { section: 7, start: '16:00', end: '16:45' },
  { section: 8, start: '16:55', end: '17:40' },
  { section: 9, start: '19:00', end: '19:45' },
  { section: 10, start: '19:55', end: '20:40' },
  { section: 11, start: '20:50', end: '21:35' },
  { section: 12, start: '21:45', end: '22:30' },
];

export const DEFAULT_CONFIG: SemesterConfig = { currentWeek: 1, sections: DEFAULT_SECTIONS };

export async function getSemesterConfig(env: Env): Promise<SemesterConfig> {
  const stored = await env.CONFIG.get<SemesterConfig>(CONFIG_KEY, 'json');
  if (stored && Array.isArray(stored.sections) && stored.sections.length > 0) {
    return { currentWeek: stored.currentWeek ?? DEFAULT_CONFIG.currentWeek, sections: stored.sections };
  }
  return DEFAULT_CONFIG;
}

export function isWithinOpenTime(openTime: string, start: string, end: string): boolean {
  const [openStart, openEnd] = openTime.split('-');
  if (!openStart || !openEnd) return false;
  return start >= openStart && end <= openEnd;
}

export function currentWeekday(): number {
  const day = new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCDay();
  return day === 0 ? 7 : day;
}
