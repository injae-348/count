import type { RedisClient } from './client.js';

const TICK_CHANNEL = 'room:tick';
const TICK_LOCK_KEY = 'tick:lock';
const LAST_ONLINE_KEY = 'tick:last_online';

/** 프로세스 간 전파(pub/sub)와 "이번 틱은 누가 보낼지" 정하는 락. */
export class Bus {
  constructor(
    private readonly pub: RedisClient,
    private readonly sub: RedisClient,
    private readonly instanceId: string,
  ) {}

  /** 발행된 틱 메시지(JSON 문자열)를 받는다. 발행한 프로세스 자신도 받는다. */
  async onTick(handler: (payload: string) => void): Promise<void> {
    this.sub.on('message', (channel, payload) => {
      if (channel === TICK_CHANNEL) handler(payload);
    });
    await this.sub.subscribe(TICK_CHANNEL);
  }

  async publishTick(payload: string): Promise<void> {
    await this.pub.publish(TICK_CHANNEL, payload);
  }

  /** 이번 틱의 리더가 되면 true. 락은 틱 간격보다 조금 짧게 풀린다. */
  async tryLead(lockMs: number): Promise<boolean> {
    const result = await this.pub.set(TICK_LOCK_KEY, this.instanceId, 'PX', lockMs, 'NX');
    return result === 'OK';
  }

  /** 마지막으로 발행한 접속자 수를 바꾸고, 이전 값을 돌려준다(없으면 null). */
  async swapLastOnline(online: number): Promise<number | null> {
    const previous = await this.pub.set(LAST_ONLINE_KEY, online, 'GET');
    return previous === null ? null : Number(previous);
  }
}
