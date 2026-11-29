import type { RedisClient } from './client.js';

// 접속자 수는 프로세스(인스턴스)별로 센다.
// 단순 INCR/DECR 하나로 세면 프로세스가 죽을 때 숫자가 남기 때문에,
// 인스턴스마다 자기 몫을 기록하고 생존 신호가 끊긴 인스턴스는 합계에서 뺀다.

const COUNTS_KEY = 'presence:counts'; // HASH instanceId → 접속자 수
const HEARTBEATS_KEY = 'presence:heartbeats'; // ZSET instanceId → 마지막 생존 신호(ms)

const HEARTBEAT_INTERVAL_MS = 3_000;
const INSTANCE_TTL_MS = 10_000;

export class Presence {
  private local = 0;
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly redis: RedisClient,
    private readonly instanceId: string,
  ) {}

  async start(): Promise<void> {
    await this.heartbeat();
    this.timer = setInterval(() => {
      this.heartbeat().catch((error) => console.error('[presence] heartbeat 실패', error));
    }, HEARTBEAT_INTERVAL_MS);
  }

  async join(): Promise<void> {
    this.local += 1;
    await this.redis.hincrby(COUNTS_KEY, this.instanceId, 1);
  }

  async leave(): Promise<void> {
    this.local = Math.max(0, this.local - 1);
    await this.redis.hincrby(COUNTS_KEY, this.instanceId, -1);
  }

  /** 살아 있는 인스턴스의 합. 죽은 인스턴스 기록은 지운다. */
  async total(): Promise<number> {
    const now = Date.now();
    const [counts, alive] = await Promise.all([
      this.redis.hgetall(COUNTS_KEY),
      this.redis.zrangebyscore(HEARTBEATS_KEY, now - INSTANCE_TTL_MS, '+inf'),
    ]);
    const aliveSet = new Set(alive);
    let sum = 0;
    const dead: string[] = [];
    for (const [id, raw] of Object.entries(counts)) {
      if (aliveSet.has(id)) sum += Math.max(0, Number(raw) || 0);
      else dead.push(id);
    }
    if (dead.length > 0) {
      await this.redis
        .multi()
        .hdel(COUNTS_KEY, ...dead)
        .zrem(HEARTBEATS_KEY, ...dead)
        .exec();
    }
    return sum;
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.redis
      .multi()
      .hdel(COUNTS_KEY, this.instanceId)
      .zrem(HEARTBEATS_KEY, this.instanceId)
      .exec();
  }

  /** 생존 신호를 갱신하고, Redis 값을 로컬 실제 값으로 맞춘다(오차 자가 복구). */
  private async heartbeat(): Promise<void> {
    await this.redis
      .multi()
      .hset(COUNTS_KEY, this.instanceId, this.local)
      .zadd(HEARTBEATS_KEY, Date.now(), this.instanceId)
      .exec();
  }
}
