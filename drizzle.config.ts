import { defineConfig } from 'drizzle-kit';

// PostgreSQL로 옮길 때: dialect를 'postgresql'로, schema를 pg용 스키마 파일로 바꾼다.
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? './data/app.db' },
});
