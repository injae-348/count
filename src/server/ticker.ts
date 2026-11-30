import { type ClockoutRepository, todayKst } from '../db/clockoutRepository.js';
import { metrics } from '../metrics/index.js';
import type { Bus } from '../redis/bus.js';
import type { EmojiStore } from '../redis/emoji.js';
import type { Presence } from '../redis/presence.js';
import type { ServerTickMessage } from '../types/messages.js';

const TICK_MS = 1_000;
const LOCK_MS = 900; // 틱 간격보다 조금 짧게: 프로세스가 여러 개여도 초당 한 번만 발행된다.

export interface TickerDeps {
  bus: Bus;
  emojis: EmojiStore;
  presence: Presence;
  clockouts: ClockoutRepository;
}

/**
 * 1초마다:
 *  1) 이 프로세스에 모인 이모지를 Redis 누적분에 올린다(모든 프로세스).
 *  2) 락을 잡은 프로세스 하나만 누적분을 꺼내 접속자 수, 오늘 퇴근 수와 함께 발행한다.
 * 발행된 메시지는 pub/sub으로 모든 프로세스에 전달되고, 각자 자기 클라이언트에 보낸다.
 */
export function startTicker(deps: TickerDeps): { stop(): void } {
  let running = false;

  async function tick(): Promise<void> {
    await deps.emojis.flushLocal();
    if (!(await deps.bus.tryLead(LOCK_MS))) return;

    const [emojis, online, doneToday] = await Promise.all([
      deps.emojis.drain(),
      deps.presence.total(),
      deps.clockouts.getCount(todayKst()),
    ]);
    const changed = await deps.bus.stateChanged(`${online}:${doneToday}`);
    // 변화가 없으면 보내지 않는다.
    if (Object.keys(emojis).length === 0 && !changed) return;

    const message: ServerTickMessage = { t: 'tick', online, doneToday, emojis };
    await deps.bus.publishTick(JSON.stringify(message));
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
