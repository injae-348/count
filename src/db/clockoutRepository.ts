import { eq, sql } from 'drizzle-orm';
import type { Config } from '../config/env.js';
import { openSqlite, type SqliteDb } from './client.js';
import { dailyClockouts } from './schema.js';

/**
 * 다른 코드는 DB를 직접 부르지 않고 이 인터페이스만 쓴다.
 * PostgreSQL로 옮길 때는 이 인터페이스의 pg 구현을 추가하고 createClockoutRepository에서 고른다.
 */
export interface ClockoutRepository {
  /** 해당 날짜의 퇴근 완료 수를 1 올리고, 올린 뒤의 값을 돌려준다. */
  increment(date: string): Promise<number>;
  getCount(date: string): Promise<number>;
  ping(): Promise<void>;
  close(): Promise<void>;
}

class SqliteClockoutRepository implements ClockoutRepository {
  constructor(
    private readonly db: SqliteDb,
    private readonly closeDb: () => void,
  ) {}

  async increment(date: string): Promise<number> {
    const row = this.db
      .insert(dailyClockouts)
      .values({ date, count: 1 })
      .onConflictDoUpdate({
        target: dailyClockouts.date,
        set: { count: sql`${dailyClockouts.count} + 1` },
      })
      .returning({ count: dailyClockouts.count })
      .get();
    return row.count;
  }

  async getCount(date: string): Promise<number> {
    const row = this.db
      .select({ count: dailyClockouts.count })
      .from(dailyClockouts)
      .where(eq(dailyClockouts.date, date))
      .get();
    return row?.count ?? 0;
  }

  async ping(): Promise<void> {
    this.db.run(sql`select 1`);
  }

  async close(): Promise<void> {
    this.closeDb();
  }
}

export function createClockoutRepository(config: Config): ClockoutRepository {
  switch (config.dbDriver) {
    case 'sqlite': {
      const { db, close } = openSqlite(config.databaseUrl);
      return new SqliteClockoutRepository(db, close);
    }
  }
}

const KST_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' });

/** KST 기준 오늘 날짜 'YYYY-MM-DD'. */
export function todayKst(now: Date = new Date()): string {
  return KST_DATE.format(now);
}
