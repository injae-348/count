import { ON_TIME_GRACE_MIN } from '@shared/messages';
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

function isRecord(value: unknown): value is StampRecord {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Partial<StampRecord>;
  return (
    typeof record.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(record.date) &&
    typeof record.target === 'string' &&
    typeof record.at === 'string' &&
    typeof record.late === 'number' &&
    isRegionId(record.region) &&
    (record.order === null || typeof record.order === 'number')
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
