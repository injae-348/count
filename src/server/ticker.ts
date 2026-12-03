import {
  CHEER_PREFIX,
  COUNTER,
  type CounterDelta,
  type StatsRepository,
  todayKst,
} from '../db/statsRepository.js';
import { metrics } from '../metrics/index.js';
import type { Bus } from '../redis/bus.js';
import type { PendingCounters } from '../redis/counters.js';
import type { OnlineByRegion, Presence } from '../redis/presence.js';
import { type EmojiCounts, isEmojiKey } from '../types/messages.js';
import { REGION_IDS, type RegionId } from '../types/regions.js';
import { buildSnapshot, type TickBroadcast } from './stats.js';

const TICK_MS = 1_000;
const LOCK_MS = 900; // 틱 간격보다 조금 짧게: 프로세스가 여러 개여도 초당 한 번만 발행된다.

export interface TickerDeps {
  bus: Bus;
  counters: PendingCounters;
  presence: Presence;
  stats: StatsRepository;
}

/**
 * 1초마다:
 *  1) 이 프로세스에 모인 증가분(응원, 방문)을 Redis 누적분에 올린다(모든 프로세스).
 *  2) 락을 잡은 프로세스 하나만 누적분을 꺼내 DB에 더하고, 권역별 숫자와 함께 발행한다.
 * 발행된 내용은 pub/sub으로 모든 프로세스에 전달되고, 각자 자기 클라이언트에 방별로 보낸다.
 */
export function startTicker(deps: TickerDeps): { stop(): void } {
  let running = false;
  // 이미 기록한 그날의 최대 동시 접속. 넘을 때만 DB에 쓴다.
  const knownPeaks = new Map<string, number>();

  async function recordPeaks(date: string, online: OnlineByRegion): Promise<void> {
    for (const region of REGION_IDS) {
      const cacheKey = `${date}|${region}`;
      if (online[region] <= (knownPeaks.get(cacheKey) ?? 0)) continue;
      knownPeaks.set(cacheKey, online[region]);
      await deps.stats.raiseTo(date, region, COUNTER.peakOnline, online[region]);
    }
    // 날짜가 바뀌면 지난 날짜의 기억은 버린다.
    for (const cacheKey of knownPeaks.keys()) {
      if (!cacheKey.startsWith(date)) knownPeaks.delete(cacheKey);
    }
  }

  async function tick(): Promise<void> {
    await deps.counters.flushLocal();
    if (!(await deps.bus.tryLead(LOCK_MS))) return;

    const date = todayKst();
    const [deltas, online] = await Promise.all([deps.counters.drain(), deps.presence.totals()]);
    await deps.stats.addMany(date, deltas);
    await recordPeaks(date, online);

    const snapshot = await buildSnapshot(online, deps.stats, date);
    const emojis = cheersByRegion(deltas);
    const changed = await deps.bus.stateChanged(JSON.stringify(snapshot));
    // 변화가 없으면 보내지 않는다.
    if (Object.keys(emojis).length === 0 && !changed) return;

    const broadcast: TickBroadcast = { ...snapshot, emojis };
    await deps.bus.publishTick(JSON.stringify(broadcast));
    metrics.ticksPublished.inc();
  }

  const timer = setInterval(() => {
    if (running) return; // Redis가 느릴 때 틱이 겹치지 않게 한다.
    running = true;
    const stopTimer = metrics.tickDuration.startTimer();
    tick()
      .catch((error) => {
        metrics.tickFailures.inc();
        console.error('[ticker] 실패', error);
      })
      .finally(() => {
        stopTimer();
        running = false;
      });
  }, TICK_MS);

  return { stop: () => clearInterval(timer) };
}

/** 증가분 중 응원만 골라 권역별 묶음으로 만든다. 클라이언트에 그대로 보여 줄 내용이다. */
function cheersByRegion(deltas: CounterDelta[]): Partial<Record<RegionId, EmojiCounts>> {
  const result: Partial<Record<RegionId, EmojiCounts>> = {};
  for (const { region, key, delta } of deltas) {
    if (!key.startsWith(CHEER_PREFIX)) continue;
    const emoji = key.slice(CHEER_PREFIX.length);
    if (!isEmojiKey(emoji)) continue;
    const counts = result[region] ?? {};
    counts[emoji] = (counts[emoji] ?? 0) + delta;
    result[region] = counts;
  }
  return result;
}
