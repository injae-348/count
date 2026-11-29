import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** 날짜별 퇴근 완료 수. date는 KST 기준 'YYYY-MM-DD'. */
export const dailyClockouts = sqliteTable('daily_clockouts', {
  date: text('date').primaryKey(),
  count: integer('count').notNull().default(0),
});
