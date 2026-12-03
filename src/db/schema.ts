import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * 날짜·권역·항목별 숫자. date는 KST 기준 'YYYY-MM-DD'.
 * 항목(key)은 statsRepository.ts의 COUNTER 상수를 쓴다. 새로 세고 싶은 것이 생기면 항목만 늘리면 된다.
 */
export const dailyCounters = sqliteTable(
  'daily_counters',
  {
    date: text('date').notNull(),
    region: text('region').notNull(),
    key: text('key').notNull(),
    value: integer('value').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.date, table.region, table.key] })],
);

/** 권역을 나누기 전에 쓰던 테이블. 더는 쓰지 않지만 기록 보존을 위해 남겨 둔다. */
export const dailyClockouts = sqliteTable('daily_clockouts', {
  date: text('date').primaryKey(),
  count: integer('count').notNull().default(0),
});
