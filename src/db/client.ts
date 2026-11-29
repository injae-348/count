import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema.js';

// src/db(개발)와 dist/db(빌드) 모두에서 프로젝트 루트의 drizzle 폴더를 가리킨다.
const MIGRATIONS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../drizzle');

export function openSqlite(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
  // 잠금 대기 시간을 여는 순간부터 적용한다(여러 프로세스가 동시에 시작해도 안전).
  const sqlite = new Database(path, { timeout: 5000 });
  const db = drizzle(sqlite, { schema });
  // 여러 프로세스가 동시에 시작하면 WAL 전환과 마이그레이션이 겹쳐 한쪽이 실패할 수 있다.
  // 다시 시도하면 먼저 끝낸 쪽의 결과를 보고 그냥 통과한다.
  retry(() => sqlite.pragma('journal_mode = WAL'), 20, isBusy);
  retry(
    () => migrate(db, { migrationsFolder: MIGRATIONS_DIR }),
    5,
    () => true,
  );
  return { db, close: () => sqlite.close() };
}

function isBusy(error: unknown): boolean {
  return ((error as { code?: string }).code ?? '').startsWith('SQLITE_BUSY');
}

function retry(task: () => void, attempts: number, shouldRetry: (error: unknown) => boolean): void {
  for (let attempt = 1; ; attempt++) {
    try {
      task();
      return;
    } catch (error) {
      if (attempt >= attempts || !shouldRetry(error)) throw error;
      // 시작 시점에만 쓰는 짧은 동기 대기.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    }
  }
}

export type SqliteDb = ReturnType<typeof openSqlite>['db'];
