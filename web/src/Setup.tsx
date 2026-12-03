import type { RoomsResponse } from '@shared/messages';
import {
  REGIONS,
  type RegionId,
  regionName,
  regionOfSido,
  SIDOS,
  type SidoId,
} from '@shared/regions';
import { type FormEvent, useEffect, useState } from 'react';
import { people } from './time';
import { ROOMS_URL } from './useRoom';

const QUICK_TIMES = ['17:00', '17:30', '18:00', '18:30', '19:00'];
const ROOMS_REFRESH_MS = 5000;
/** 전국 접속자가 이보다 적으면 지도에 접속자 대신 오늘 퇴근한 사람 수를 보여 준다(빈 지도 방지). */
const QUIET_BELOW = 5;
/** 그날 도장이 이만큼은 쌓인 방만 칼퇴율 순위에 올린다. 사용자가 늘면 올린다. */
const RANK_MIN_STAMPS = 10;
const BUBBLE_MIN = 56; // px. 사람이 없는 방의 원 크기
const BUBBLE_MAX = 88; // px. 가장 붐비는 방의 원 크기
/** 지도 위 원의 중심(가로 %, 세로 %). 권역을 한반도에서의 위치대로 놓는다. */
const BUBBLE_SPOT: Record<RegionId, [number, number]> = {
  seoul: [44, 14],
  gyeonggi: [16, 31],
  gangwon: [80, 16],
  chungcheong: [42, 47],
  daegu: [80, 49],
  jeolla: [20, 66],
  busan: [72, 76],
  jeju: [40, 86],
};

// 지금 고른 모드의 색을 따른다(tokens.css).

/**
 * 처음 들어왔을 때와 설정을 바꿀 때 쓰는 두 단계 화면: 1) 퇴근 지역 2) 퇴근 시간.
 * 지역을 먼저 두어, 첫 화면에서 사람들이 방에 모여 있는 모습부터 보여 준다.
 */
export function TimeSetup({
  initialTime,
  initialSido,
  onChoose,
  onCancel,
}: {
  initialTime: string;
  initialSido: SidoId | null;
  onChoose: (time: string, sido: SidoId) => void;
  onCancel?: () => void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [value, setValue] = useState(initialTime);
  const [sido, setSido] = useState<SidoId | null>(initialSido);
  const [region, setRegion] = useState<RegionId | null>(
    initialSido ? regionOfSido(initialSido) : null,
  );
  const timeOk = /^\d{2}:\d{2}$/.test(value);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (step === 1) {
      if (sido) setStep(2);
    } else if (timeOk && sido) {
      onChoose(value, sido);
    }
  };

  const pickRegion = (next: RegionId) => {
    setRegion(next);
    const inRegion = SIDOS.filter((item) => item.region === next);
    // 시도가 하나뿐인 권역은 바로 정해진다. 여럿이면 아래에서 고른다.
    setSido(inRegion.length === 1 ? (inRegion[0]?.id ?? null) : null);
  };

  return (
    <form className="shell setup" onSubmit={submit}>
      <nav className="steps" aria-label="설정 단계">
        <button
          type="button"
          className="steps__item"
          aria-current={step === 1 ? 'step' : undefined}
          onClick={() => setStep(1)}
        >
          <b>1</b> 퇴근 지역
        </button>
        <button
          type="button"
          className="steps__item"
          aria-current={step === 2 ? 'step' : undefined}
          disabled={!sido}
          onClick={() => setStep(2)}
        >
          <b>2</b> 퇴근 시간
        </button>
      </nav>

      {step === 1 ? (
        <RegionStep
          region={region}
          sido={sido}
          onPickRegion={pickRegion}
          onPickSido={setSido}
          onCancel={onCancel}
        />
      ) : (
        <>
          <h1 className="setup__title">몇 시에 퇴근하세요?</h1>
          <p className="setup__note">
            {region
              ? `0이 되면 ${regionName(region)} 방 사람들과 같이 퇴근해요.`
              : '0이 되면 같이 퇴근해요.'}
          </p>

          <div className="setup__card">
            <label className="setup__label" htmlFor="clockout-time">
              퇴근 시간
            </label>
            <input
              id="clockout-time"
              className="setup__time"
              type="time"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              required
            />
            <div className="setup__quick">
              {QUICK_TIMES.map((quick) => (
                <button
                  key={quick}
                  type="button"
                  className="setup__chip"
                  aria-pressed={quick === value}
                  onClick={() => setValue(quick)}
                >
                  {quick}
                </button>
              ))}
            </div>
            <p className="setup__hint">이 기기에만 저장돼요. 나중에 언제든 바꿀 수 있어요.</p>
          </div>

          <div className="setup__nav">
            <button type="button" className="setup__back" onClick={() => setStep(1)}>
              이전
            </button>
            <button type="submit" className="setup__next" disabled={!timeOk}>
              {onCancel ? '이대로 바꾸기' : '방에 들어가기'}
            </button>
          </div>
        </>
      )}
    </form>
  );
}

function RegionStep({
  region,
  sido,
  onPickRegion,
  onPickSido,
  onCancel,
}: {
  region: RegionId | null;
  sido: SidoId | null;
  onPickRegion: (region: RegionId) => void;
  onPickSido: (sido: SidoId) => void;
  onCancel?: () => void;
}) {
  const rooms = useRooms();
  // 지금 접속자가 거의 없을 때는 오늘 퇴근한 사람 수를 대신 보여 준다.
  const quiet = rooms !== null && rooms.all.online < QUIET_BELOW && rooms.all.doneToday > 0;
  const countFor = (id: RegionId) =>
    rooms ? (quiet ? rooms.regions[id].doneToday : rooms.regions[id].online) : 0;
  const largest = Math.max(1, ...REGIONS.map((item) => countFor(item.id)));
  const sidos = region ? SIDOS.filter((item) => item.region === region) : [];

  // 순위는 칼퇴율로 매긴다. 인원수로 매기면 인구가 많은 지역만 늘 1등이기 때문이다.
  // 도장이 너무 적은 방은 한두 명으로 비율이 튀어서 순위에서 뺀다.
  const byRate = rooms
    ? REGIONS.map((item) => {
        const { doneToday, onTimeToday } = rooms.regions[item.id];
        return { ...item, doneToday, rate: doneToday > 0 ? onTimeToday / doneToday : 0 };
      })
        .filter((item) => item.doneToday >= RANK_MIN_STAMPS)
        .sort((x, y) => y.rate - x.rate || y.doneToday - x.doneToday)
        .slice(0, 3)
        .map((item) => ({ ...item, text: `${Math.round(item.rate * 100)}%` }))
    : [];
  // 칼퇴율을 낼 만큼 도장이 쌓이지 않았으면, 지도에 보여 주는 숫자가 큰 순으로 대신한다.
  const byCount = REGIONS.map((item) => ({ ...item, value: countFor(item.id) }))
    .filter((item) => item.value > 0)
    .sort((x, y) => y.value - x.value)
    .slice(0, 3)
    .map((item) => ({ ...item, text: `${people(item.value)}명` }));
  const ranked = byRate.length > 0;
  const top3 = ranked ? byRate : byCount;

  return (
    <>
      <h1 className="setup__title">퇴근 지역을 골라 주세요</h1>
      <p className="setup__note" aria-live="polite">
        {rooms === null
          ? '퇴근을 기다리는 사람들이 모이는 방이에요.'
          : quiet
            ? '원 안의 숫자는 오늘 퇴근한 사람 수예요.'
            : rooms.all.online > 0
              ? `지금 전국에서 ${people(rooms.all.online)}명이 퇴근을 기다리고 있어요.`
              : '퇴근을 기다리는 사람들이 모이는 방이에요. 첫 번째로 들어가 보세요.'}
      </p>

      <div className="bubbles">
        {REGIONS.map((item, index) => {
          const value = countFor(item.id);
          // 숫자가 큰 방일수록 원이 크다. 누르기 어렵지 않게 가장 작은 크기를 정해 둔다.
          const size = BUBBLE_MIN + (BUBBLE_MAX - BUBBLE_MIN) * Math.sqrt(value / largest);
          const [left, top] = BUBBLE_SPOT[item.id];
          return (
            <button
              key={item.id}
              type="button"
              className="bubbles__item"
              style={{
                left: `${left}%`,
                top: `${top}%`,
                width: size,
                height: size,
                animationDelay: `${index * 45}ms`,
              }}
              aria-pressed={item.id === region}
              aria-label={`${item.name} ${rooms ? `${people(value)}명` : ''}`}
              onClick={() => onPickRegion(item.id)}
            >
              <span className="bubbles__name">{item.short}</span>
              <span className="bubbles__count">{rooms ? people(value) : '-'}</span>
            </button>
          );
        })}
      </div>

      {/* 세부 지역 자리는 항상 같은 곳에 둔다. 어느 권역을 눌러도 화면 구성이 똑같이 유지된다. */}
      <div className="setup__sidos">
        <span className="setup__label">
          {!region
            ? '지도에서 지역을 눌러 주세요'
            : sidos.length > 1
              ? `${regionName(region)} 중 어디에서 일하세요?`
              : '고른 지역'}
        </span>
        <div className="setup__sido-list">
          {sidos.map((item) => (
            <button
              key={item.id}
              type="button"
              className="setup__chip"
              aria-pressed={item.id === sido}
              onClick={() => onPickSido(item.id)}
            >
              {item.name}
            </button>
          ))}
        </div>
      </div>

      {top3.length > 0 && (
        <div className="rank">
          <span className="setup__label">
            {ranked
              ? '오늘 칼퇴율이 높은 방'
              : quiet
                ? '오늘 퇴근한 사람이 많은 방'
                : '지금 가장 붐비는 방'}
          </span>
          <ol className="rank__list">
            {top3.map((item, index) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="rank__item"
                  aria-pressed={item.id === region}
                  onClick={() => onPickRegion(item.id)}
                >
                  <b>{index + 1}</b>
                  <span className="rank__name">{item.name}</span>
                  <span className="rank__count">{item.text}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="setup__nav">
        {onCancel && (
          <button type="button" className="setup__back" onClick={onCancel}>
            그대로 두기
          </button>
        )}
        <button type="submit" className="setup__next" disabled={!sido}>
          다음
        </button>
      </div>
    </>
  );
}

/** 방에 들어가기 전에 방마다 몇 명이 있는지 읽어 온다. 화면이 떠 있는 동안 주기적으로 새로 읽는다. */
function useRooms(): RoomsResponse | null {
  const [rooms, setRooms] = useState<RoomsResponse | null>(null);

  useEffect(() => {
    let stopped = false;
    const load = () => {
      fetch(ROOMS_URL)
        .then((response) => (response.ok ? (response.json() as Promise<RoomsResponse>) : null))
        .then((data) => {
          if (!stopped && data) setRooms(data);
        })
        .catch(() => {
          // 못 읽어도 지역은 고를 수 있다. 숫자만 비워 둔다.
        });
    };
    load();
    const timer = setInterval(load, ROOMS_REFRESH_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, []);

  return rooms;
}
