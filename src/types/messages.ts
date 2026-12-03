// 클라이언트와 공유하는 메시지 타입. 이 파일은 Node 전용 코드를 가져오지 않는다.

import type { RegionId } from './regions.js';

export const EMOJI_KEYS = ['fire', 'clap', 'cry', 'coffee', 'run'] as const;
export type EmojiKey = (typeof EMOJI_KEYS)[number];

/** 목표 시간에서 이만큼(분) 안에 도장을 찍으면 칼퇴로 센다. 목표보다 일찍 찍어도 칼퇴다. */
export const ON_TIME_GRACE_MIN = 10;
/** 도장에 실어 보내는 '목표와의 차이(분)'로 받아 주는 범위. 벗어나면 이 범위로 자른다. */
export const MAX_LATE_MIN = 720;

/** 종류별 개수. 0인 종류는 생략한다. */
export type EmojiCounts = Partial<Record<EmojiKey, number>>;

/** 한 범위(내 권역 또는 전국)의 숫자들. 날짜는 한국 시간 기준이다. */
export interface RoomStats {
  /** 지금 접속해 있는 사람 수. */
  online: number;
  /** 오늘 퇴근 도장을 찍은 사람 수. */
  doneToday: number;
  /** 그중 칼퇴한 사람 수. */
  onTimeToday: number;
  /** 오늘 보낸 응원 수(모든 종류 합계). */
  cheersToday: number;
}

/** GET /rooms 응답. 방에 들어가기 전에, 방마다 몇 명이 있는지 보여 줄 때 쓴다. */
export interface RoomsResponse {
  regions: Record<RegionId, RoomStats>;
  all: RoomStats;
}

// ── 클라이언트 → 서버 ─────────────────────────────
// 접속 주소에 고른 시도를 붙인다: /ws?sido=seoul

export interface ClientEmojiMessage {
  t: 'emoji';
  e: EmojiKey;
}

/** 퇴근 도장. late는 목표 시간과의 차이(분)다. 늦었으면 양수, 일찍 나왔으면 음수. */
export interface ClientDoneMessage {
  t: 'done';
  late: number;
}

export type ClientMessage = ClientEmojiMessage | ClientDoneMessage;

// ── 서버 → 클라이언트 ─────────────────────────────

/** 접속 직후 한 번. region은 들어간 방(권역)이다. */
export interface ServerHelloMessage {
  t: 'hello';
  region: RegionId;
  here: RoomStats;
  all: RoomStats;
}

/** 최대 1초에 한 번. 변화가 없으면 보내지 않는다. emojis는 내 권역에서 직전 1초 동안 모인 응원이다. */
export interface ServerTickMessage {
  t: 'tick';
  here: RoomStats;
  all: RoomStats;
  emojis: EmojiCounts;
}

/** 'done'에 대한 응답. here는 내 권역에서 오늘 몇 번째로 도장을 찍었는지다. */
export interface ServerDoneMessage {
  t: 'done';
  here: number;
}

export type ServerMessage = ServerHelloMessage | ServerTickMessage | ServerDoneMessage;

export function isEmojiKey(value: unknown): value is EmojiKey {
  return typeof value === 'string' && (EMOJI_KEYS as readonly string[]).includes(value);
}
