// 클라이언트와 공유하는 메시지 타입. 이 파일은 Node 전용 코드를 가져오지 않는다.

export const EMOJI_KEYS = ['fire', 'clap', 'cry', 'coffee', 'run'] as const;
export type EmojiKey = (typeof EMOJI_KEYS)[number];

/** 종류별 개수. 0인 종류는 생략한다. */
export type EmojiCounts = Partial<Record<EmojiKey, number>>;

// ── 클라이언트 → 서버 ─────────────────────────────

export interface ClientEmojiMessage {
  t: 'emoji';
  e: EmojiKey;
}

export interface ClientDoneMessage {
  t: 'done';
}

export type ClientMessage = ClientEmojiMessage | ClientDoneMessage;

// ── 서버 → 클라이언트 ─────────────────────────────

/** 접속 직후 한 번. */
export interface ServerHelloMessage {
  t: 'hello';
  online: number;
  /** 오늘(한국 시간) 퇴근 완료한 사람 수. */
  doneToday: number;
}

/** 최대 1초에 한 번. 변화가 없으면 보내지 않는다. */
export interface ServerTickMessage {
  t: 'tick';
  online: number;
  /** 오늘(한국 시간) 퇴근 완료한 사람 수. */
  doneToday: number;
  emojis: EmojiCounts;
}

/** 'done'에 대한 응답. count는 오늘 퇴근 완료한 사람 수. */
export interface ServerDoneMessage {
  t: 'done';
  count: number;
}

export type ServerMessage = ServerHelloMessage | ServerTickMessage | ServerDoneMessage;

export function isEmojiKey(value: unknown): value is EmojiKey {
  return typeof value === 'string' && (EMOJI_KEYS as readonly string[]).includes(value);
}
