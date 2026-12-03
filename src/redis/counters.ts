import type { CounterDelta } from '../db/statsRepository.js';
import { isRegionId, type RegionId } from '../types/regions.js';
import type { RedisClient } from './client.js';

const PENDING_KEY = 'counters:pending'; // HASH 'region|항목' → 아직 반영하지 않은 증가분

/**
 * 세는 것들(응원, 방문 등)의 증가분을 모아 두는 곳.
 * 일어날 때마다 Redis에 쓰지 않는다. 프로세스 안에서 모았다가 틱마다 한 번에 올리고,
 * 틱을 맡은 프로세스가 꺼내서 전송과 저장에 쓴다.
 */
export class PendingCounters {
  private buffer = new Map<string, number>();

  constructor(private readonly redis: RedisClient) {}

  add(region: RegionId, key: string, amount = 1): void {
    const field = `${region}|${key}`;
    this.buffer.set(field, (this.buffer.get(field) ?? 0) + amount);
  }

  /** 이 프로세스에 모인 증가분을 Redis 누적분에 더한다. */
  async flushLocal(): Promise<void> {
    if (this.buffer.size === 0) return;
    const batch = this.buffer;
    this.buffer = new Map();
    const pipeline = this.redis.pipeline();
    for (const [field, amount] of batch) pipeline.hincrby(PENDING_KEY, field, amount);
    try {
      await pipeline.exec();
    } catch (error) {
      // 실패하면 다음 틱에 다시 올리도록 되돌려 놓는다.
      for (const [field, amount] of batch) {
        this.buffer.set(field, (this.buffer.get(field) ?? 0) + amount);
      }
      throw error;
    }
  }

  /** 전체 누적분을 꺼내면서 비운다(원자적). 틱 리더만 부른다. */
  async drain(): Promise<CounterDelta[]> {
    const results = await this.redis.multi().hgetall(PENDING_KEY).del(PENDING_KEY).exec();
    const raw = (results?.[0]?.[1] ?? {}) as Record<string, string>;
    const deltas: CounterDelta[] = [];
    for (const [field, value] of Object.entries(raw)) {
      const separator = field.indexOf('|');
      const region = field.slice(0, separator);
      const delta = Number(value);
      if (isRegionId(region) && delta > 0) {
        deltas.push({ region, key: field.slice(separator + 1), delta });
      }
    }
    return deltas;
  }
}
