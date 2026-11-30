import type { ClientMessage, EmojiCounts, EmojiKey, ServerMessage } from '@shared/messages';
import { useCallback, useEffect, useRef, useState } from 'react';

const WS_URL: string = import.meta.env.VITE_WS_URL ?? `ws://${location.hostname}:3000/ws`;
const MAX_TAPS_PER_SECOND = 8; // 서버가 받아 주는 속도보다 조금 느리게 보낸다.

export interface Room {
  /** 지금 같이 기다리는 사람 수. 아직 모르면 null. */
  online: number | null;
  connected: boolean;
  /** 오늘 퇴근한 사람 수. 아직 모르면 null. */
  doneToday: number | null;
  /** 내 퇴근 완료가 기록됐으면 true. */
  doneAcked: boolean;
  /** 보냈으면 true. 너무 빨리 눌러서 건너뛰었으면 false. */
  sendEmoji(key: EmojiKey): boolean;
  sendDone(): void;
}

/** 방에 접속해 있는 동안의 연결. 끊기면 간격을 늘려 가며 다시 붙는다. */
export function useRoom(onEmojis: (counts: EmojiCounts) => void): Room {
  const [online, setOnline] = useState<number | null>(null);
  const [connected, setConnected] = useState(false);
  const [doneToday, setDoneToday] = useState<number | null>(null);
  const [doneAcked, setDoneAcked] = useState(false);

  const socket = useRef<WebSocket | null>(null);
  const wantsDone = useRef(false);
  const taps = useRef<number[]>([]);
  const emojiHandler = useRef(onEmojis);
  emojiHandler.current = onEmojis;

  useEffect(() => {
    let closed = false;
    let retryMs = 1000;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const send = (ws: WebSocket, message: ClientMessage) => ws.send(JSON.stringify(message));

    function connect() {
      const ws = new WebSocket(WS_URL);
      socket.current = ws;

      ws.onopen = () => {
        retryMs = 1000;
        setConnected(true);
        if (wantsDone.current) send(ws, { t: 'done' });
      };
      ws.onmessage = (event) => {
        let message: ServerMessage;
        try {
          message = JSON.parse(String(event.data)) as ServerMessage;
        } catch {
          return;
        }
        if (message.t === 'hello') {
          setOnline(message.online);
          setDoneToday(message.doneToday);
        } else if (message.t === 'tick') {
          setOnline(message.online);
          setDoneToday(message.doneToday);
          emojiHandler.current(message.emojis);
        } else if (message.t === 'done') {
          wantsDone.current = false;
          setDoneToday(message.count);
          setDoneAcked(true);
        }
      };
      ws.onclose = () => {
        setConnected(false);
        if (closed) return;
        retryTimer = setTimeout(connect, retryMs);
        retryMs = Math.min(retryMs * 2, 10_000);
      };
    }

    connect();
    return () => {
      closed = true;
      clearTimeout(retryTimer);
      socket.current?.close();
    };
  }, []);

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

  const sendDone = useCallback(() => {
    if (wantsDone.current) return;
    wantsDone.current = true;
    const ws = socket.current;
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ t: 'done' } satisfies ClientMessage));
    }
  }, []);

  return { online, connected, doneToday, doneAcked, sendEmoji, sendDone };
}
