import { Redis } from 'ioredis';

export type RedisClient = Redis;

export function createRedis(url: string, name: string): RedisClient {
  const client = new Redis(url, {
    connectionName: name,
    maxRetriesPerRequest: 2,
    retryStrategy: (attempt) => Math.min(attempt * 200, 2000),
  });
  client.on('error', (error) => {
    console.error(`[redis:${name}] ${error.message}`);
  });
  return client;
}
