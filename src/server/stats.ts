import { CHEER_PREFIX, COUNTER, type StatsRepository } from '../db/statsRepository.js';
import type { OnlineByRegion } from '../redis/presence.js';
import type { EmojiCounts, RoomStats, RoomsResponse } from '../types/messages.js';
import { isRegionId, REGION_IDS, type RegionId } from '../types/regions.js';

/** 어느 한 시점의 권역별 숫자와 전국 합계. GET /rooms 응답과 같은 모양이다. */
export type Snapshot = RoomsResponse;

/** 프로세스 간에 전파하는 틱 한 번의 내용. 각 프로세스가 권역별 메시지로 풀어서 보낸다. */
export interface TickBroadcast extends Snapshot {
  emojis: Partial<Record<RegionId, EmojiCounts>>;
}

export async function buildSnapshot(
  online: OnlineByRegion,
  stats: StatsRepository,
  date: string,
): Promise<Snapshot> {
  const regions = Object.fromEntries(
    REGION_IDS.map((region) => [
      region,
      { online: online[region], doneToday: 0, onTimeToday: 0, cheersToday: 0 },
    ]),
  ) as Record<RegionId, RoomStats>;

  for (const row of await stats.readDay(date)) {
    if (!isRegionId(row.region)) continue;
    const target = regions[row.region];
    if (row.key === COUNTER.clockout) target.doneToday = row.value;
    else if (row.key === COUNTER.onTime) target.onTimeToday = row.value;
    else if (row.key.startsWith(CHEER_PREFIX)) target.cheersToday += row.value;
  }

  const all: RoomStats = { online: 0, doneToday: 0, onTimeToday: 0, cheersToday: 0 };
  for (const region of REGION_IDS) {
    all.online += regions[region].online;
    all.doneToday += regions[region].doneToday;
    all.onTimeToday += regions[region].onTimeToday;
    all.cheersToday += regions[region].cheersToday;
  }
  return { regions, all };
}
