import { isSidoId, type SidoId } from '@shared/regions';

// 카운트다운은 전부 기기에서 계산한다. 서버는 남은 시간을 모른다.

const TIME_KEY = 'clockout-time';

export function loadTime(): string | null {
  const value = localStorage.getItem(TIME_KEY);
  return value && /^\d{2}:\d{2}$/.test(value) ? value : null;
}

export function saveTime(time: string): void {
  localStorage.setItem(TIME_KEY, time);
}

/** 오늘 날짜의 퇴근 시각. */
export function targetToday(time: string, now: Date): Date {
  const [hours = 18, minutes = 0] = time.split(':').map(Number);
  const target = new Date(now);
  target.setHours(hours, minutes, 0, 0);
  return target;
}

export interface Remaining {
  hours: number;
  minutes: number;
  seconds: number;
  totalMs: number;
}

export function remaining(time: string, now: Date): Remaining {
  const totalMs = Math.max(0, targetToday(time, now).getTime() - now.getTime());
  const totalSeconds = Math.ceil(totalMs / 1000);
  return {
    hours: Math.floor(totalSeconds / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    totalMs,
  };
}

/** 목표 시간이 지난 뒤 흐른 시간(야근 시간). 아직 안 지났으면 null. */
export function elapsed(time: string, now: Date): Remaining | null {
  const totalMs = now.getTime() - targetToday(time, now).getTime();
  if (totalMs < 0) return null;
  const totalSeconds = Math.floor(totalMs / 1000);
  return {
    hours: Math.floor(totalSeconds / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    totalMs,
  };
}

/** 지금 도장을 찍으면 목표와 몇 분 차이인지. 늦었으면 양수, 이르면 음수. */
export function lateMinutes(time: string, now: Date): number {
  return Math.trunc((now.getTime() - targetToday(time, now).getTime()) / 60_000);
}

export type Design = 'clear' | 'cinema';
const DESIGN_KEY = 'clockout-design';

export function loadDesign(): Design | null {
  const value = localStorage.getItem(DESIGN_KEY);
  return value === 'clear' || value === 'cinema' ? value : null;
}

export function saveDesign(design: Design): void {
  localStorage.setItem(DESIGN_KEY, design);
}

export const pad = (value: number) => String(value).padStart(2, '0');
export const people = (value: number) => value.toLocaleString('ko-KR');

const CHEERED_KEY = 'clockout-cheered';

/** 응원을 한 번이라도 보내 본 기기인지. 처음인 사람에게만 버튼을 강조한다. */
export function hasCheered(): boolean {
  return localStorage.getItem(CHEERED_KEY) === '1';
}

export function markCheered(): void {
  localStorage.setItem(CHEERED_KEY, '1');
}

const SIDO_KEY = 'clockout-sido';

/** 고른 시도. 어느 방(권역)에 들어갈지 정한다. */
export function loadSido(): SidoId | null {
  const value = localStorage.getItem(SIDO_KEY);
  return isSidoId(value) ? value : null;
}

export function saveSido(sido: SidoId): void {
  localStorage.setItem(SIDO_KEY, sido);
}
