import { type EmojiCounts, type EmojiKey, isEmojiKey } from '../types/messages.js';
import type { RedisClient } from './client.js';

const PENDING_KEY = 'emoji:pending'; // HASH 이모지 종류 → 아직 전송하지 않은 개수

// 누를 때마다 Redis에 쓰지 않는다. 프로세스 안에서 모았다가 틱마다 한 번에 올린다.
export class EmojiStore {
  private buffer = new Map<EmojiKey, number>();

  constructor(private readonly redis: RedisClient) {}

  add(key: EmojiKey): void {
    this.buffer.set(key, (this.buffer.get(key) ?? 0) + 1);
  }

  /** 이 프로세스에 모인 개수를 Redis 누적분에 더한다. */
  async flushLocal(): Promise<void> {
    if (this.buffer.size === 0) return;
    const batch = this.buffer;
    this.buffer = new Map();
    const pipeline = this.redis.pipeline();
    for (const [key, count] of batch) pipeline.hincrby(PENDING_KEY, key, count);
    try {
      await pipeline.exec();
    } catch (error) {
      // 실패하면 다음 틱에 다시 올리도록 되돌려 놓는다.
      for (const [key, count] of batch) this.buffer.set(key, (this.buffer.get(key) ?? 0) + count);
      throw error;
    }
  }

  /** 전체 누적분을 꺼내면서 비운다(원자적). 틱 리더만 부른다. */
  async drain(): Promise<EmojiCounts> {
    const results = await this.redis.multi().hgetall(PENDING_KEY).del(PENDING_KEY).exec();
    const raw = (results?.[0]?.[1] ?? {}) as Record<string, string>;
    const counts: EmojiCounts = {};
    for (const [key, value] of Object.entries(raw)) {
      const count = Number(value);
      if (isEmojiKey(key) && count > 0) counts[key] = count;
    }
    return counts;
  }
}
