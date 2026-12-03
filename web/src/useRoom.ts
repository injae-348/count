import type {
  ClientMessage,
  EmojiCounts,
  EmojiKey,
  RoomStats,
  ServerMessage,
} from '@shared/messages';
import type { RegionId, SidoId } from '@shared/regions';
import { useCallback, useEffect, useRef, useState } from 'react';

const WS_URL: string = import.meta.env.VITE_WS_URL ?? `ws://${location.hostname}:3000/ws`;
/** 방마다 몇 명이 있는지 읽는 주소. 웹소켓 주소와 같은 서버다. */
export const ROOMS_URL = `${WS_URL.replace(/^ws/, 'http').replace(/\/ws$/, '')}/rooms`;
const MAX_TAPS_PER_SECOND = 8; // 서버가 받아 주는 속도보다 조금 느리게 보낸다.

export interface Room {
  connected: boolean;
  /** 들어간 방(권역). 아직 모르면 null. */
  region: RegionId | null;
  /** 내 권역의 숫자. 아직 모르면 null. */
  here: RoomStats | null;
  /** 전국 합계. 아직 모르면 null. */
  all: RoomStats | null;
  /** 내 도장이 기록됐으면, 내 권역에서 몇 번째인지. 아직이면 null. */
  doneOrder: number | null;
  /** 보냈으면 true. 너무 빨리 눌러서 건너뛰었으면 false. */
  sendEmoji(key: EmojiKey): boolean;
  /** 퇴근 도장을 보낸다. late는 목표 시간과의 차이(분). 끊겨 있으면 다시 붙었을 때 보낸다. */
  sendDone(late: number): void;
}

/**
 * 고른 시도의 방에 접속해 있는 동안의 연결. 시도를 아직 고르지 않았으면 접속하지 않는다.
 * 끊기면 간격을 늘려 가며 다시 붙는다.
 */
export function useRoom(sido: SidoId | null, onEmojis: (counts: EmojiCounts) => void): Room {
  const [connected, setConnected] = useState(false);
  const [region, setRegion] = useState<RegionId | null>(null);
  const [here, setHere] = useState<RoomStats | null>(null);
  const [all, setAll] = useState<RoomStats | null>(null);
  const [doneOrder, setDoneOrder] = useState<number | null>(null);

  const socket = useRef<WebSocket | null>(null);
  const pendingLate = useRef<number | null>(null);
  const taps = useRef<number[]>([]);
  const emojiHandler = useRef(onEmojis);
  emojiHandler.current = onEmojis;

  useEffect(() => {
    if (!sido) return;
    let closed = false;
    let retryMs = 1000;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const send = (ws: WebSocket, message: ClientMessage) => ws.send(JSON.stringify(message));

    function connect() {
      const ws = new WebSocket(`${WS_URL}?sido=${sido}`);
      socket.current = ws;

      ws.onopen = () => {
        retryMs = 1000;
        setConnected(true);
        if (pendingLate.current !== null) send(ws, { t: 'done', late: pendingLate.current });
      };
      ws.onmessage = (event) => {
        let message: ServerMessage;
        try {
          message = JSON.parse(String(event.data)) as ServerMessage;
        } catch {
          return;
        }
        if (message.t === 'hello') {
          setRegion(message.region);
          setHere(message.here);
          setAll(message.all);
        } else if (message.t === 'tick') {
          setHere(message.here);
          setAll(message.all);
          emojiHandler.current(message.emojis);
        } else if (message.t === 'done') {
          pendingLate.current = null;
          setDoneOrder(message.here);
          const count = message.here;
          setHere((current) => (current ? { ...current, doneToday: count } : current));
        }
      };
      ws.onclose = () => {
        setConnected(false);
        if (closed) return;
        // 서버가 재시작하면 모두가 같은 순간에 다시 붙지 않도록 대기 시간을 각자 흩는다.
        retryTimer = setTimeout(connect, retryMs * (0.5 + Math.random()));
        retryMs = Math.min(retryMs * 2, 10_000);
      };
    }

    connect();
    return () => {
      closed = true;
      clearTimeout(retryTimer);
      socket.current?.close();
      setConnected(false);
      setHere(null);
      setAll(null);
    };
  }, [sido]);

  const sendEmoji = useCallback((key: EmojiKey) => {
    const ws = socket.current;
    if (ws?.readyState !== WebSocket.OPEN) return false;
    const now = Date.now();
    taps.current = taps.current.filter((at) => now - at < 1000);
    if (taps.current.length >= MAX_TAPS_PER_SECOND) return false;
    taps.current.push(now);
    ws.send(JSON.stringify({ t: 'emoji', e: key } satisfies ClientMessage));
    return true;
  }, []);

  const sendDone = useCallback((late: number) => {
    if (pendingLate.current !== null) return;
    pendingLate.current = late;
    const ws = socket.current;
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ t: 'done', late } satisfies ClientMessage));
    }
  }, []);

  return { connected, region, here, all, doneOrder, sendEmoji, sendDone };
}
