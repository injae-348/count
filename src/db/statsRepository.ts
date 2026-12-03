import { and, eq, sql } from 'drizzle-orm';
import type { Config } from '../config/env.js';
import type { EmojiKey } from '../types/messages.js';
import type { RegionId } from '../types/regions.js';
import { openSqlite, type SqliteDb } from './client.js';
import { dailyCounters } from './schema.js';

/** 세는 항목. 날짜와 권역마다 따로 쌓인다. */
export const COUNTER = {
  /** 퇴근 도장을 찍은 사람 수. */
  clockout: 'clockout',
  /** 그중 칼퇴한 사람 수. */
  onTime: 'on_time',
  /** 칼퇴하지 못한 사람들의 늦은 시간 합(분). 평균 야근 시간을 낼 때 쓴다. */
  overtimeMinutes: 'overtime_minutes',
  /** 접속한 횟수(같은 사람이 다시 들어오면 또 센다). */
  visit: 'visit',
  /** 그날 동시에 가장 많이 접속해 있던 사람 수. */
  peakOnline: 'peak_online',
  /** 응원 종류별 개수. */
  cheer: (emoji: EmojiKey) => `cheer:${emoji}`,
} as const;

export const CHEER_PREFIX = 'cheer:';

export interface CounterDelta {
  region: RegionId;
  key: string;
  delta: number;
}

export interface CounterRow {
  region: string;
  key: string;
  value: number;
}

/**
 * 다른 코드는 DB를 직접 부르지 않고 이 인터페이스만 쓴다.
 * PostgreSQL로 옮길 때는 이 인터페이스의 pg 구현을 추가하고 createStatsRepository에서 고른다.
 */
export interface StatsRepository {
  /** 항목 하나를 1 올리고, 올린 뒤의 값을 돌려준다. */
  increment(date: string, region: RegionId, key: string): Promise<number>;
  /** 여러 항목을 한 번에 더한다. */
  addMany(date: string, deltas: CounterDelta[]): Promise<void>;
  /** 지금 값보다 클 때만 그 값으로 올린다(최댓값 기록용). */
  raiseTo(date: string, region: RegionId, key: string, value: number): Promise<void>;
  /** 그날의 모든 항목. */
  readDay(date: string): Promise<CounterRow[]>;
  ping(): Promise<void>;
  close(): Promise<void>;
}

class SqliteStatsRepository implements StatsRepository {
  constructor(
    private readonly db: SqliteDb,
    private readonly closeDb: () => void,
  ) {}

  async increment(date: string, region: RegionId, key: string): Promise<number> {
    const row = this.db
      .insert(dailyCounters)
      .values({ date, region, key, value: 1 })
      .onConflictDoUpdate({
        target: [dailyCounters.date, dailyCounters.region, dailyCounters.key],
        set: { value: sql`${dailyCounters.value} + 1` },
      })
      .returning({ value: dailyCounters.value })
      .get();
    return row.value;
  }

  async addMany(date: string, deltas: CounterDelta[]): Promise<void> {
    if (deltas.length === 0) return;
    this.db.transaction((tx) => {
      for (const { region, key, delta } of deltas) {
        tx.insert(dailyCounters)
          .values({ date, region, key, value: delta })
          .onConflictDoUpdate({
            target: [dailyCounters.date, dailyCounters.region, dailyCounters.key],
            set: { value: sql`${dailyCounters.value} + ${delta}` },
          })
          .run();
      }
    });
  }

  async raiseTo(date: string, region: RegionId, key: string, value: number): Promise<void> {
    this.db
      .insert(dailyCounters)
      .values({ date, region, key, value })
      .onConflictDoUpdate({
        target: [dailyCounters.date, dailyCounters.region, dailyCounters.key],
        set: { value: sql`max(${dailyCounters.value}, ${value})` },
      })
      .run();
  }

  async readDay(date: string): Promise<CounterRow[]> {
    return this.db
      .select({
        region: dailyCounters.region,
        key: dailyCounters.key,
        value: dailyCounters.value,
      })
      .from(dailyCounters)
      .where(and(eq(dailyCounters.date, date)))
      .all();
  }

  async ping(): Promise<void> {
    this.db.run(sql`select 1`);
  }

  async close(): Promise<void> {
    this.closeDb();
  }
}

export function createStatsRepository(config: Config): StatsRepository {
  switch (config.dbDriver) {
    case 'sqlite': {
      const { db, close } = openSqlite(config.databaseUrl);
      return new SqliteStatsRepository(db, close);
    }
  }
}

const KST_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' });

/** KST 기준 오늘 날짜 'YYYY-MM-DD'. */
export function todayKst(now: Date = new Date()): string {
  return KST_DATE.format(now);
}
