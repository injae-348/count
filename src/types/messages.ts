// 클라이언트와 공유하는 메시지 타입. 이 파일은 Node 전용 코드를 가져오지 않는다.

import type { RegionId } from './regions.js';

export const EMOJI_KEYS = ['fire', 'clap', 'cry', 'coffee', 'run'] as const;
export type EmojiKey = (typeof EMOJI_KEYS)[number];

/** 종류별 개수. 0인 종류는 생략한다. */
export type EmojiCounts = Partial<Record<EmojiKey, number>>;

/** 한 범위(내 권역 또는 전국)의 숫자들. 날짜는 한국 시간 기준이다. */
export interface RoomStats {
  /** 지금 접속해 있는 사람 수. */
  online: number;
  /** 오늘 퇴근 완료한 사람 수. */
  doneToday: number;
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

export interface ClientDoneMessage {
  t: 'done';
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

/** 'done'에 대한 응답. here는 내 퇴근이 반영된, 내 권역의 오늘 퇴근 수다. */
export interface ServerDoneMessage {
  t: 'done';
  here: number;
}

export type ServerMessage = ServerHelloMessage | ServerTickMessage | ServerDoneMessage;

export function isEmojiKey(value: unknown): value is EmojiKey {
  return typeof value === 'string' && (EMOJI_KEYS as readonly string[]).includes(value);
}
