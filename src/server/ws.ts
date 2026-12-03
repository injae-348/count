import type { IncomingMessage, Server } from 'node:http';
import { type RawData, type WebSocket, WebSocketServer } from 'ws';
import { COUNTER, type StatsRepository, todayKst } from '../db/statsRepository.js';
import { metrics } from '../metrics/index.js';
import type { PendingCounters } from '../redis/counters.js';
import type { Presence } from '../redis/presence.js';
import {
  isEmojiKey,
  MAX_LATE_MIN,
  ON_TIME_GRACE_MIN,
  type ServerMessage,
  type ServerTickMessage,
} from '../types/messages.js';
import { isSidoId, REGION_IDS, type RegionId, regionOfSido } from '../types/regions.js';
import type { Snapshot, TickBroadcast } from './stats.js';

const WS_PATH = '/ws';
const MAX_PAYLOAD_BYTES = 256;
const MAX_MESSAGES_PER_SECOND = 10;
const PING_INTERVAL_MS = 30_000;

interface ConnectionState {
  region: RegionId;
  alive: boolean;
  windowStart: number;
  windowCount: number;
  done: boolean;
}

export interface WsDeps {
  presence: Presence;
  counters: PendingCounters;
  stats: StatsRepository;
  allowedOrigins: readonly string[];
  /** 접속 직후 보낼 숫자들. */
  snapshot(): Promise<Snapshot>;
}

export interface WsHub {
  /** 틱 한 번을 권역별 메시지로 풀어, 이 프로세스에 붙은 클라이언트에 보낸다. */
  broadcast(tick: TickBroadcast): void;
  close(): Promise<void>;
}

export function attachWebSocket(server: Server, deps: WsDeps): WsHub {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_PAYLOAD_BYTES,
    perMessageDeflate: false, // 메시지가 작아서 압축 비용이 더 크다.
  });
  const states = new WeakMap<WebSocket, ConnectionState>();
  // 권역(방)별로 이 프로세스에 붙은 연결.
  const rooms = new Map<RegionId, Set<WebSocket>>(REGION_IDS.map((region) => [region, new Set()]));
  // 권역별로 마지막에 보낸 숫자. 같으면 다시 보내지 않는다.
  const lastSent = new Map<RegionId, string>();

  server.on('upgrade', (req, socket, head) => {
    const region = admit(req, deps.allowedOrigins);
    if (!region) {
      metrics.upgradesRejected.inc();
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, region));
  });

  function onConnection(ws: WebSocket, region: RegionId): void {
    const state: ConnectionState = {
      region,
      alive: true,
      windowStart: 0,
      windowCount: 0,
      done: false,
    };
    states.set(ws, state);
    rooms.get(region)?.add(ws);
    metrics.connections.inc();
    metrics.connectionsOpened.inc();
    deps.counters.add(region, COUNTER.visit);

    // 자기 자신이 반영된 뒤에 hello를 보낸다. 캐시가 아직 갱신 전이어도 최소 1명(본인)이다.
    deps.presence
      .join(region)
      .catch(logError('join'))
      .then(() => deps.snapshot())
      .then((snapshot) => {
        const here = snapshot.regions[region];
        send(ws, {
          t: 'hello',
          region,
          here: { ...here, online: Math.max(1, here.online) },
          all: { ...snapshot.all, online: Math.max(1, snapshot.all.online) },
        });
      }, logError('hello'));

    ws.on('pong', () => {
      state.alive = true;
    });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => {
      rooms.get(region)?.delete(ws);
      metrics.connections.dec();
      deps.presence.leave(region).catch(logError('leave'));
    });
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      if (!withinRateLimit(state)) {
        metrics.messages.inc({ result: 'rate_limited' });
        return;
      }
      metrics.messages.inc({ result: handleMessage(ws, state, data) });
    });
  }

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
    const { t, e, late } = message as { t?: unknown; e?: unknown; late?: unknown };

    if (t === 'emoji' && isEmojiKey(e)) {
      deps.counters.add(state.region, COUNTER.cheer(e));
      return 'emoji';
    }
    if (t === 'done') {
      // 연결당 한 번만 센다.
      if (state.done || typeof late !== 'number' || !Number.isFinite(late)) return 'invalid';
      state.done = true;
      const lateMin = Math.max(-MAX_LATE_MIN, Math.min(MAX_LATE_MIN, Math.round(late)));
      deps.stats.increment(todayKst(), state.region, COUNTER.clockout).then(
        (here) => {
          metrics.clockouts.inc();
          // 칼퇴 여부와 늦은 시간은 다음 틱에 묶어서 기록한다.
          if (lateMin <= ON_TIME_GRACE_MIN) deps.counters.add(state.region, COUNTER.onTime);
          if (lateMin > 0) deps.counters.add(state.region, COUNTER.overtimeMinutes, lateMin);
          send(ws, { t: 'done', here });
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
    broadcast(tick) {
      const all = JSON.stringify(tick.all);
      for (const [region, sockets] of rooms) {
        const emojis = tick.emojis[region];
        // 숫자가 그대로이고 응원도 없으면 이 방에는 보내지 않는다.
        const numbers = `${JSON.stringify(tick.regions[region])}${all}`;
        if (!emojis && lastSent.get(region) === numbers) continue;
        lastSent.set(region, numbers);
        if (sockets.size === 0) continue;

        const message: ServerTickMessage = {
          t: 'tick',
          here: tick.regions[region],
          all: tick.all,
          emojis: emojis ?? {},
        };
        const payload = JSON.stringify(message);
        for (const ws of sockets) {
          if (ws.readyState === ws.OPEN) ws.send(payload);
        }
      }
    },
    close() {
      clearInterval(pingTimer);
      for (const ws of wss.clients) ws.close(1001);
      return new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}

/** 접속을 받아들일지 정하고, 받아들이면 들어갈 방(권역)을 돌려준다. */
function admit(req: IncomingMessage, allowedOrigins: readonly string[]): RegionId | null {
  let url: URL;
  try {
    url = new URL(req.url ?? '', 'http://localhost');
  } catch {
    return null;
  }
  if (url.pathname !== WS_PATH) return null;

  if (allowedOrigins.length > 0) {
    const origin = req.headers.origin;
    if (typeof origin !== 'string' || !allowedOrigins.includes(origin)) return null;
  }

  const sido = url.searchParams.get('sido');
  return isSidoId(sido) ? regionOfSido(sido) : null;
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
