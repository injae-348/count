import type { IncomingMessage, Server } from 'node:http';
import { type RawData, type WebSocket, WebSocketServer } from 'ws';
import { type ClockoutRepository, todayKst } from '../db/clockoutRepository.js';
import { metrics } from '../metrics/index.js';
import type { EmojiStore } from '../redis/emoji.js';
import type { Presence } from '../redis/presence.js';
import { isEmojiKey, type ServerMessage } from '../types/messages.js';

const WS_PATH = '/ws';
const MAX_PAYLOAD_BYTES = 256;
const MAX_MESSAGES_PER_SECOND = 10;
const PING_INTERVAL_MS = 30_000;

interface ConnectionState {
  alive: boolean;
  windowStart: number;
  windowCount: number;
  done: boolean;
}

export interface WsDeps {
  presence: Presence;
  emojis: EmojiStore;
  clockouts: ClockoutRepository;
  allowedOrigins: readonly string[];
  /** 접속 직후 보낼 숫자들. */
  snapshot(): Promise<{ online: number; doneToday: number }>;
}

export interface WsHub {
  /** 이 프로세스에 붙은 모든 클라이언트에 같은 문자열을 보낸다. */
  broadcast(payload: string): void;
  close(): Promise<void>;
}

export function attachWebSocket(server: Server, deps: WsDeps): WsHub {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_PAYLOAD_BYTES,
    perMessageDeflate: false, // 메시지가 작아서 압축 비용이 더 크다.
  });
  const states = new WeakMap<WebSocket, ConnectionState>();

  server.on('upgrade', (req, socket, head) => {
    if (!isAllowed(req, deps.allowedOrigins)) {
      metrics.upgradesRejected.inc();
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws: WebSocket) => {
    const state: ConnectionState = { alive: true, windowStart: 0, windowCount: 0, done: false };
    states.set(ws, state);
    metrics.connections.inc();
    metrics.connectionsOpened.inc();

    // 자기 자신이 반영된 뒤에 hello를 보낸다. 캐시가 아직 갱신 전이어도 최소 1명(본인)이다.
    deps.presence
      .join()
      .catch(logError('join'))
      .then(() => deps.snapshot())
      .then(
        ({ online, doneToday }) => send(ws, { t: 'hello', online: Math.max(1, online), doneToday }),
        logError('hello'),
      );

    ws.on('pong', () => {
      state.alive = true;
    });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => {
      metrics.connections.dec();
      deps.presence.leave().catch(logError('leave'));
    });
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      if (!withinRateLimit(state)) {
        metrics.messages.inc({ result: 'rate_limited' });
        return;
      }
      metrics.messages.inc({ result: handleMessage(ws, state, data) });
    });
  });

  /** 메시지를 처리하고, 지표에 남길 처리 결과를 돌려준다. */
  function handleMessage(
    ws: WebSocket,
    state: ConnectionState,
    data: RawData,
  ): 'emoji' | 'done' | 'invalid' {
    let message: unknown;
    try {
      message = JSON.parse(data.toString());
    } catch {
      return 'invalid';
    }
    if (typeof message !== 'object' || message === null) return 'invalid';
    const { t, e } = message as { t?: unknown; e?: unknown };

    if (t === 'emoji' && isEmojiKey(e)) {
      deps.emojis.add(e);
      return 'emoji';
    }
    if (t === 'done') {
      // 연결당 한 번만 센다.
      if (state.done) return 'invalid';
      state.done = true;
      deps.clockouts.increment(todayKst()).then(
        (count) => {
          metrics.clockouts.inc();
          send(ws, { t: 'done', count });
        },
        (error) => {
          state.done = false;
          logError('done')(error);
        },
      );
      return 'done';
    }
    return 'invalid';
  }

  // 응답 없는 연결을 주기적으로 끊는다.
  const pingTimer = setInterval(() => {
    for (const ws of wss.clients) {
      const state = states.get(ws);
      if (!state?.alive) {
        ws.terminate();
        continue;
      }
      state.alive = false;
      ws.ping();
    }
  }, PING_INTERVAL_MS);

  return {
    broadcast(payload) {
      for (const ws of wss.clients) {
        if (ws.readyState === ws.OPEN) ws.send(payload);
      }
    },
    close() {
      clearInterval(pingTimer);
      for (const ws of wss.clients) ws.close(1001);
      return new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}

function isAllowed(req: IncomingMessage, allowedOrigins: readonly string[]): boolean {
  if ((req.url ?? '').split('?')[0] !== WS_PATH) return false;
  if (allowedOrigins.length === 0) return true;
  const origin = req.headers.origin;
  return typeof origin === 'string' && allowedOrigins.includes(origin);
}

function withinRateLimit(state: ConnectionState): boolean {
  const now = Date.now();
  if (now - state.windowStart >= 1000) {
    state.windowStart = now;
    state.windowCount = 0;
  }
  state.windowCount += 1;
  return state.windowCount <= MAX_MESSAGES_PER_SECOND;
}

function send(ws: WebSocket, message: ServerMessage): void {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
}

function logError(where: string) {
  return (error: unknown) => console.error(`[ws] ${where} 실패`, error);
}
