import { REGION_IDS, type RegionId } from '../types/regions.js';
import type { RedisClient } from './client.js';

// 접속자 수는 프로세스(인스턴스)와 권역별로 센다.
// 단순 INCR/DECR 하나로 세면 프로세스가 죽을 때 숫자가 남기 때문에,
// 인스턴스마다 자기 몫을 기록하고 생존 신호가 끊긴 인스턴스는 합계에서 뺀다.

const COUNTS_KEY = 'presence:counts'; // HASH 'instanceId|region' → 접속자 수
const HEARTBEATS_KEY = 'presence:heartbeats'; // ZSET instanceId → 마지막 생존 신호(ms)

const HEARTBEAT_INTERVAL_MS = 3_000;
const INSTANCE_TTL_MS = 10_000;

export type OnlineByRegion = Record<RegionId, number>;

function emptyCounts(): OnlineByRegion {
  return Object.fromEntries(REGION_IDS.map((region) => [region, 0])) as OnlineByRegion;
}

export class Presence {
  private local = emptyCounts();
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly redis: RedisClient,
    private readonly instanceId: string,
  ) {}

  private field(region: RegionId): string {
    return `${this.instanceId}|${region}`;
  }

  async start(): Promise<void> {
    await this.heartbeat();
    this.timer = setInterval(() => {
      this.heartbeat().catch((error) => console.error('[presence] heartbeat 실패', error));
    }, HEARTBEAT_INTERVAL_MS);
  }

  async join(region: RegionId): Promise<void> {
    this.local[region] += 1;
    await this.redis.hincrby(COUNTS_KEY, this.field(region), 1);
  }

  async leave(region: RegionId): Promise<void> {
    this.local[region] = Math.max(0, this.local[region] - 1);
    await this.redis.hincrby(COUNTS_KEY, this.field(region), -1);
  }

  /** 살아 있는 인스턴스의 권역별 합. 죽은 인스턴스 기록은 지운다. */
  async totals(): Promise<OnlineByRegion> {
    const now = Date.now();
    const [counts, alive] = await Promise.all([
      this.redis.hgetall(COUNTS_KEY),
      this.redis.zrangebyscore(HEARTBEATS_KEY, now - INSTANCE_TTL_MS, '+inf'),
    ]);
    const aliveSet = new Set(alive);
    const totals = emptyCounts();
    const deadFields: string[] = [];
    const deadInstances = new Set<string>();

    for (const [field, raw] of Object.entries(counts)) {
      const [instance = '', region = ''] = field.split('|');
      if (!aliveSet.has(instance)) {
        deadFields.push(field);
        deadInstances.add(instance);
      } else if (region in totals) {
        totals[region as RegionId] += Math.max(0, Number(raw) || 0);
      }
    }
    if (deadFields.length > 0) {
      await this.redis
        .multi()
        .hdel(COUNTS_KEY, ...deadFields)
        .zrem(HEARTBEATS_KEY, ...deadInstances)
        .exec();
    }
    return totals;
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.redis
      .multi()
      .hdel(COUNTS_KEY, ...REGION_IDS.map((region) => this.field(region)))
      .zrem(HEARTBEATS_KEY, this.instanceId)
      .exec();
  }

  /** 생존 신호를 갱신하고, Redis 값을 로컬 실제 값으로 맞춘다(오차 자가 복구). */
  private async heartbeat(): Promise<void> {
    const fields: Record<string, number> = {};
    for (const region of REGION_IDS) fields[this.field(region)] = this.local[region];
    await this.redis
      .multi()
      .hset(COUNTS_KEY, fields)
      .zadd(HEARTBEATS_KEY, Date.now(), this.instanceId)
      .exec();
  }
}
