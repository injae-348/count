// 환경 변수는 여기서만 읽는다. 다른 코드는 process.env를 직접 보지 않는다.

try {
  process.loadEnvFile();
} catch {
  // .env가 없으면 이미 주입된 환경 변수만 쓴다(Docker 등).
}

function str(name: string, fallback: string): string {
  const value = process.env[name]?.trim();
  return value ? value : fallback;
}

function int(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`환경 변수 ${name}는 양의 정수여야 합니다.`);
  }
  return value;
}

function list(name: string): string[] {
  return (process.env[name] ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

const dbDriver = str('DB_DRIVER', 'sqlite');
if (dbDriver !== 'sqlite') {
  throw new Error(`지원하지 않는 DB_DRIVER입니다: ${dbDriver}`);
}

export const config = {
  port: int('PORT', 3000),
  host: str('HOST', '0.0.0.0'),
  /** Prometheus 지표 전용 포트. 외부에 공개하지 않는다. */
  metricsPort: int('METRICS_PORT', 9100),
  redisUrl: str('REDIS_URL', 'redis://localhost:6379'),
  dbDriver: dbDriver as 'sqlite',
  databaseUrl: str('DATABASE_URL', './data/app.db'),
  /** 비어 있으면 Origin 검사를 하지 않는다(로컬 개발용). */
  allowedOrigins: list('ALLOWED_ORIGINS'),
} as const;

export type Config = typeof config;
