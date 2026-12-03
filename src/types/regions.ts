// 지역 목록은 이 파일 하나에서만 관리한다(서버와 화면이 함께 쓴다).
// 사용자는 시도를 고르고, 서버는 그 시도가 속한 권역을 방으로 쓴다.
// 행정구역이 바뀌거나 방을 더 잘게 나눌 때는 여기만 고치면 된다.

/** 방 단위. 사람이 적은 초기에 방이 비지 않도록 시도를 묶었다. short는 좁은 자리에 쓰는 줄임말이다. */
export const REGIONS = [
  { id: 'seoul', name: '서울', short: '서울' },
  { id: 'gyeonggi', name: '경기·인천', short: '경인' },
  { id: 'gangwon', name: '강원', short: '강원' },
  { id: 'chungcheong', name: '충청', short: '충청' },
  { id: 'jeolla', name: '전라', short: '전라' },
  { id: 'daegu', name: '대구·경북', short: '대경' },
  { id: 'busan', name: '부산·울산·경남', short: '부울경' },
  { id: 'jeju', name: '제주', short: '제주' },
] as const;

export type RegionId = (typeof REGIONS)[number]['id'];

/** 사용자가 고르는 단위. 광주와 전남은 2026년 7월에 합쳐져 한 항목이다. */
export const SIDOS = [
  { id: 'seoul', name: '서울', region: 'seoul' },
  { id: 'gyeonggi', name: '경기', region: 'gyeonggi' },
  { id: 'incheon', name: '인천', region: 'gyeonggi' },
  { id: 'gangwon', name: '강원', region: 'gangwon' },
  { id: 'daejeon', name: '대전', region: 'chungcheong' },
  { id: 'sejong', name: '세종', region: 'chungcheong' },
  { id: 'chungbuk', name: '충북', region: 'chungcheong' },
  { id: 'chungnam', name: '충남', region: 'chungcheong' },
  { id: 'gwangju', name: '광주·전남', region: 'jeolla' },
  { id: 'jeonbuk', name: '전북', region: 'jeolla' },
  { id: 'daegu', name: '대구', region: 'daegu' },
  { id: 'gyeongbuk', name: '경북', region: 'daegu' },
  { id: 'busan', name: '부산', region: 'busan' },
  { id: 'ulsan', name: '울산', region: 'busan' },
  { id: 'gyeongnam', name: '경남', region: 'busan' },
  { id: 'jeju', name: '제주', region: 'jeju' },
] as const satisfies readonly { id: string; name: string; region: RegionId }[];

export type SidoId = (typeof SIDOS)[number]['id'];

export const REGION_IDS: readonly RegionId[] = REGIONS.map((region) => region.id);

export function isSidoId(value: unknown): value is SidoId {
  return typeof value === 'string' && SIDOS.some((sido) => sido.id === value);
}

export function isRegionId(value: unknown): value is RegionId {
  return typeof value === 'string' && (REGION_IDS as readonly string[]).includes(value);
}

export function regionOfSido(sido: SidoId): RegionId {
  return (SIDOS.find((item) => item.id === sido) as (typeof SIDOS)[number]).region;
}

export function regionName(region: RegionId): string {
  return (REGIONS.find((item) => item.id === region) as (typeof REGIONS)[number]).name;
}
