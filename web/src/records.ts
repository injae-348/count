import { MAX_LATE_MIN, ON_TIME_GRACE_MIN } from '@shared/messages';
import { isRegionId, type RegionId } from '@shared/regions';

// 내 퇴근 기록. 서버에는 올리지 않고 이 기기에만 쌓는다.

/** 퇴근 도장 하나. 하루에 하나만 생긴다. */
export interface StampRecord {
  /** 도장을 찍은 날(기기 시간 기준) 'YYYY-MM-DD' */
  date: string;
  /** 그날의 목표 퇴근 시간 'HH:MM' */
  target: string;
  /** 실제로 도장을 찍은 시각 'HH:MM' */
  at: string;
  /** 목표와의 차이(분). 늦었으면 양수, 일찍 나왔으면 음수. */
  late: number;
  /** 그날 들어가 있던 방(권역) */
  region: RegionId;
  /** 그 권역에서 몇 번째로 찍었는지. 서버 응답을 받기 전에는 null. */
  order: number | null;
}

const RECORDS_KEY = 'clockout-records';

const two = (value: number) => String(value).padStart(2, '0');

export function dateKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export function clockText(now: Date = new Date()): string {
  return `${two(now.getHours())}:${two(now.getMinutes())}`;
}

const CLOCK_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * 기록 하나가 올바른 모양인지 꼼꼼히 본다.
 * 백업에서 가져온 내용은 남이 만든 파일일 수도 있어서, 모양이 조금이라도 다르면 받지 않는다.
 */
function isRecord(value: unknown): value is StampRecord {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Partial<StampRecord>;
  return (
    typeof record.date === 'string' &&
    DATE_PATTERN.test(record.date) &&
    typeof record.target === 'string' &&
    CLOCK_PATTERN.test(record.target) &&
    typeof record.at === 'string' &&
    CLOCK_PATTERN.test(record.at) &&
    typeof record.late === 'number' &&
    Number.isInteger(record.late) &&
    Math.abs(record.late) <= MAX_LATE_MIN &&
    isRegionId(record.region) &&
    (record.order === null ||
      (typeof record.order === 'number' && Number.isInteger(record.order) && record.order > 0))
  );
}

/** 날짜를 키로 한 전체 기록. 저장된 내용이 깨져 있으면 읽을 수 있는 것만 돌려준다. */
export function loadRecords(): Record<string, StampRecord> {
  try {
    const raw = JSON.parse(localStorage.getItem(RECORDS_KEY) ?? '{}') as unknown;
    if (typeof raw !== 'object' || raw === null) return {};
    const records: Record<string, StampRecord> = {};
    for (const value of Object.values(raw)) {
      if (isRecord(value)) records[value.date] = value;
    }
    return records;
  } catch {
    return {};
  }
}

export function saveRecord(record: StampRecord): void {
  const records = loadRecords();
  records[record.date] = record;
  localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
}

/** 오늘 찍은 도장. 아직 안 찍었으면 null. */
export function todayRecord(now: Date = new Date()): StampRecord | null {
  return loadRecords()[dateKey(now)] ?? null;
}

export function isOnTime(late: number): boolean {
  return late <= ON_TIME_GRACE_MIN;
}

/** 분을 '1시간 12분'처럼 읽기 좋게. */
export function minutesText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}분`;
  return rest === 0 ? `${hours}시간` : `${hours}시간 ${rest}분`;
}

/** 도장 결과를 한 문장으로. */
export function resultText(late: number): string {
  if (late === 0) return '정시에 나왔어요. 칼퇴 성공';
  if (late < 0) return `목표보다 ${minutesText(-late)} 일찍 나왔어요. 칼퇴 성공`;
  if (isOnTime(late)) return `목표보다 ${minutesText(late)} 뒤에 나왔어요. 칼퇴 성공`;
  return `목표보다 ${minutesText(late)} 늦게 나왔어요`;
}

// ── 요약 ─────────────────────────────────────────

export interface Summary {
  /** 이번 달에 칼퇴한 날 수 */
  onTimeThisMonth: number;
  /** 이번 달에 도장을 찍은 날 수 */
  stampsThisMonth: number;
  /** 이번 달에 칼퇴하지 못한 날의 늦은 시간 합(분) */
  overtimeThisMonth: number;
  /** 가장 최근 도장부터 거슬러 올라가며 이어진 칼퇴 일수. 도장이 없는 날은 건너뛴다. */
  streak: number;
}

export function summarize(records: Record<string, StampRecord>, now: Date = new Date()): Summary {
  const month = dateKey(now).slice(0, 7);
  const sorted = Object.values(records).sort((x, y) => (x.date < y.date ? 1 : -1));

  let streak = 0;
  for (const record of sorted) {
    if (!isOnTime(record.late)) break;
    streak += 1;
  }

  const thisMonth = sorted.filter((record) => record.date.startsWith(month));
  return {
    onTimeThisMonth: thisMonth.filter((record) => isOnTime(record.late)).length,
    stampsThisMonth: thisMonth.length,
    // 칼퇴로 친 날의 몇 분은 야근으로 세지 않는다.
    overtimeThisMonth: thisMonth.reduce(
      (sum, record) => sum + (isOnTime(record.late) ? 0 : record.late),
      0,
    ),
    streak,
  };
}

/** 잔디 한 칸의 진하기. 0은 도장 없음, 4는 칼퇴, 야근은 길수록 옅다. */
export function grassLevel(record: StampRecord | undefined): 0 | 1 | 2 | 3 | 4 {
  if (!record) return 0;
  if (isOnTime(record.late)) return 4;
  if (record.late <= 30) return 3;
  if (record.late <= 90) return 2;
  return 1;
}

/**
 * 잔디에 그릴 날짜들. 오늘이 든 주를 마지막 열로, 주마다 월요일부터 일요일까지 한 열이다.
 * 오늘보다 뒤의 날은 null로 채운다.
 */
export function grassWeeks(weeks: number, now: Date = new Date()): (string | null)[][] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const mondayOffset = (today.getDay() + 6) % 7; // 월요일을 0으로
  const start = new Date(today);
  start.setDate(today.getDate() - mondayOffset - (weeks - 1) * 7);

  return Array.from({ length: weeks }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => {
      const date = new Date(start);
      date.setDate(start.getDate() + week * 7 + day);
      return date > today ? null : dateKey(date);
    }),
  );
}

// ── 백업과 이전 ───────────────────────────────────
// 기록은 이 기기에만 있어서, 기기를 바꿀 때 직접 옮길 수 있게 한다.

const BACKUP_APP = 'clockout';
const BACKUP_VERSION = 1;
const CODE_PREFIX = 'CLOCKOUT1:';
/** 가져올 수 있는 백업의 최대 크기(글자 수). 터무니없이 큰 입력은 읽지 않는다. */
export const MAX_BACKUP_CHARS = 1_000_000;

interface Backup {
  app: typeof BACKUP_APP;
  v: typeof BACKUP_VERSION;
  exportedAt: string;
  records: StampRecord[];
}

/** 지금 기기의 기록 전체를 백업 내용(JSON 글자)으로 만든다. */
export function exportBackup(): string {
  const backup: Backup = {
    app: BACKUP_APP,
    v: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    records: Object.values(loadRecords()).sort((x, y) => (x.date < y.date ? -1 : 1)),
  };
  return JSON.stringify(backup);
}

/** 백업 내용을 복사해 옮기기 쉬운 한 줄 코드로 바꾼다. 파일을 못 쓰는 환경을 위한 것이다. */
export function backupCode(): string {
  return CODE_PREFIX + btoa(exportBackup());
}

export interface ImportResult {
  /** 새로 들어온 날 수 */
  added: number;
  /** 이 기기에 이미 있어서 그대로 둔 날 수 */
  kept: number;
}

/**
 * 백업(파일 내용이나 코드)을 읽어 이 기기의 기록에 합친다.
 * 같은 날짜가 이미 있으면 이 기기의 것을 그대로 둔다. 알아볼 수 없는 백업이면 null을 돌려준다.
 */
export function importBackup(input: string): ImportResult | null {
  const text = input.trim();
  if (text.length === 0 || text.length > MAX_BACKUP_CHARS) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(text.startsWith(CODE_PREFIX) ? atob(text.slice(CODE_PREFIX.length)) : text);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const backup = parsed as Partial<Backup>;
  if (backup.app !== BACKUP_APP || backup.v !== BACKUP_VERSION || !Array.isArray(backup.records)) {
    return null;
  }

  const records = loadRecords();
  let added = 0;
  let kept = 0;
  for (const candidate of backup.records as unknown[]) {
    if (!isRecord(candidate)) continue;
    if (records[candidate.date]) {
      kept += 1;
      continue;
    }
    // 아는 항목만 골라 담는다. 백업에 다른 값이 섞여 있어도 저장하지 않는다.
    records[candidate.date] = {
      date: candidate.date,
      target: candidate.target,
      at: candidate.at,
      late: candidate.late,
      region: candidate.region,
      order: candidate.order,
    };
    added += 1;
  }
  if (added > 0) localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
  return { added, kept };
}
