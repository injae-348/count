import { EMOJI_KEYS, ON_TIME_GRACE_MIN } from '@shared/messages';
import { resultText } from '../records';
import { pad, people } from '../time';
import {
  Bump,
  type Burst,
  CheerButton,
  cheerLine,
  type DesignProps,
  EMOJI_LABEL,
  Icon,
  isAlone,
  ModeToggle,
  ShareButton,
  StampButton,
} from './shared';

// 객석: 가운데 통로를 둔 좌우 두 블록.
const ROWS = 6;
const COLS = 10; // 왼쪽 5 + 오른쪽 5
const SEATS = ROWS * COLS;
const MY_SEAT = 3 * COLS + 6; // 넷째 줄, 오른쪽 블록 둘째 자리
const CHEER_MS = 1200; // 응원한 자리가 밝게 보이는 시간
const MAX_CHEERS_PER_BURST = 12;

/** 내 자리를 뺀 나머지 자리가 채워지는 순서. 항상 같아야 사람이 늘어도 자리가 뒤섞이지 않는다. */
const FILL_ORDER = shuffled(
  Array.from({ length: SEATS }, (_, index) => index).filter((index) => index !== MY_SEAT),
  7,
);

function shuffled(items: number[], seed: number): number[] {
  const result = [...items];
  let state = seed;
  for (let i = result.length - 1; i > 0; i--) {
    state = (state * 1103515245 + 12345) % 2147483648;
    const j = state % (i + 1);
    [result[i], result[j]] = [result[j] as number, result[i] as number];
  }
  return result;
}

/** 사람이 객석보다 많으면 자리 하나가 여러 명을 뜻한다. */
function seating(online: number | null) {
  const others = Math.max(0, (online ?? 1) - 1);
  const perSeat = Math.max(1, Math.ceil(others / (SEATS - 1)));
  const filled = Math.min(SEATS - 1, Math.ceil(others / perSeat));
  return { perSeat, occupied: FILL_ORDER.slice(0, filled) };
}

type SeatState = 'empty' | 'waiting' | 'cheer' | 'mine' | 'mine-cheer' | 'left';

function seatStates(occupied: number[], bursts: Burst[], now: number, done: boolean): SeatState[] {
  const states: SeatState[] = Array.from({ length: SEATS }, () => 'empty');
  for (const index of occupied) states[index] = 'waiting';
  states[MY_SEAT] = done ? 'left' : 'mine';

  for (const burst of bursts) {
    if (now - burst.at > CHEER_MS) continue;
    if (burst.mine) {
      if (!done) states[MY_SEAT] = 'mine-cheer';
      continue;
    }
    // 누가 눌렀는지는 서버가 알려 주지 않으므로, 개수만큼 앉은 자리 중에서 골라 밝힌다.
    const total = Object.values(burst.counts).reduce((sum, value) => sum + (value ?? 0), 0);
    const picks = shuffled(occupied, burst.id + 1).slice(0, Math.min(total, MAX_CHEERS_PER_BURST));
    for (const index of picks) states[index] = 'cheer';
  }
  return states;
}

/** 다크 모드: 위에 스크린, 아래에 객석. */
export function Cinema(props: DesignProps) {
  const online = props.here?.online ?? null;
  const doneToday = props.here?.doneToday ?? null;
  const { perSeat, occupied } = seating(online);
  const states = seatStates(occupied, props.bursts, props.now, props.done);
  const alone = isAlone(props);
  const cheer = cheerLine(props);
  const block = (from: number) =>
    Array.from({ length: ROWS * 5 }, (_, index) => {
      const seat = Math.floor(index / 5) * COLS + from + (index % 5);
      return <span key={seat} className={`cinema__seat cinema__seat--${states[seat]}`} />;
    });

  return (
    <div className="shell cinema">
      <header className="cinema__top">
        <button
          type="button"
          className="cinema__pill cinema__pill--left"
          onClick={props.onOpenRecords}
        >
          <Icon name="calendar" size={16} />내 기록
        </button>
        <button type="button" className="cinema__pill" onClick={props.onEditTime}>
          <Icon name="clock" size={16} />
          {props.time} 퇴근
        </button>
        <ModeToggle dark={props.dark} onToggle={props.onToggleMode} />
      </header>

      {props.done ? <DoneScreen {...props} /> : <WaitingScreen {...props} />}
      <div className="cinema__beam" aria-hidden="true" />

      <p className="cinema__headline" aria-live="polite">
        {props.done ? (
          doneToday === null ? (
            '오늘 자리를 뜬 사람을 세는 중이에요'
          ) : props.record?.order ? (
            <>
              오늘 {props.regionName}에서 <b>{people(props.record.order)}</b>번째로 자리를 떴어요
            </>
          ) : (
            <>
              오늘 {props.regionName}에서 <b>{people(doneToday)}</b>명이 자리를 떴어요
            </>
          )
        ) : !props.connected ? (
          '연결이 끊겼어요. 다시 연결하는 중이에요'
        ) : online === null ? (
          '객석을 세는 중이에요'
        ) : (
          <>
            {alone ? (
              `${props.regionName} 객석에 지금은 혼자예요`
            ) : (
              <>
                {props.regionName} 객석{' '}
                <b>
                  <Bump value={online}>{people(online)}</Bump>
                </b>
                명
              </>
            )}
            <span className="cinema__headline-sub">
              {props.all && props.all.online > online
                ? `전국 ${people(props.all.online)}명`
                : alone
                  ? '곧 붐벼요'
                  : '같이 기다리는 중'}
            </span>
          </>
        )}
      </p>

      <div className="cinema__hall" aria-hidden="true">
        <div className="cinema__block">{block(0)}</div>
        <div className="cinema__block">{block(5)}</div>
      </div>

      {alone && !props.done ? (
        <div className="cinema__invite">
          <span>링크를 보내 같이 기다려요</span>
          <ShareButton className="cinema__share" />
        </div>
      ) : (
        <div className="cinema__legend">
          {props.done ? (
            <span>
              <i className="cinema__seat cinema__seat--left" />
              비운 내 자리
            </span>
          ) : (
            <span>
              <i className="cinema__seat cinema__seat--mine" />내 자리
            </span>
          )}
          <span>
            <i className="cinema__seat cinema__seat--waiting" />
            {perSeat > 1 ? `기다리는 사람(자리마다 ${people(perSeat)}명)` : '기다리는 사람'}
          </span>
          {!props.done && (
            <span>
              <i className="cinema__seat cinema__seat--cheer" />
              방금 응원
            </span>
          )}
        </div>
      )}

      {props.here && props.all && (
        <p className="cinema__today">
          <span>
            오늘 퇴근{' '}
            <b>
              <Bump value={props.here.doneToday}>{people(props.here.doneToday)}</Bump>
            </b>
            명
            <small>
              칼퇴 {people(props.here.onTimeToday)}명, 전국 {people(props.all.doneToday)}명
            </small>
          </span>
          <span>
            오늘 응원 <b>{people(props.here.cheersToday)}</b>개
            <small>전국 {people(props.all.cheersToday)}개</small>
          </span>
        </p>
      )}

      {props.done ? (
        <div className="cinema__after">
          {props.connected && online !== null && online > 1 && (
            <p>객석에 아직 {people(online - 1)}명이 남아 있어요.</p>
          )}
          <p>내일 {props.time}에 다시 만나요</p>
        </div>
      ) : (
        <div className="cinema__send">
          <span
            className={
              cheer.sent ? 'cinema__send-label cinema__send-label--sent' : 'cinema__send-label'
            }
            aria-live="polite"
          >
            {cheer.text}
          </span>
          <div className="cinema__keys">
            {EMOJI_KEYS.map((key, index) => (
              <CheerButton
                key={key}
                emoji={key}
                className={`cinema__key cinema__key--${key}`}
                disabled={!props.connected}
                nudgeDelayMs={props.firstTime ? index * 90 : null}
                onPress={() => props.press(key)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function WaitingScreen({ left, overtime, recent, onStamp }: DesignProps) {
  const arrived = EMOJI_KEYS.filter((key) => (recent[key] ?? 0) > 0);
  // 목표 시간 전에는 남은 시간을, 지난 뒤에는 흐른 시간을 보여 준다.
  const shown = overtime ?? left;
  const urgent = !overtime && left.totalMs <= 10_000;
  return (
    <section className="cinema__screen">
      <span className="cinema__screen-label">
        {overtime ? '퇴근 시간이 지났어요. 야근 중' : '퇴근까지'}
      </span>
      <span
        key={urgent ? shown.seconds : 'steady'}
        className={`cinema__clock${overtime ? ' cinema__clock--over' : ''}${urgent ? ' bump' : ''}`}
        role="timer"
        aria-label={`${shown.hours}시간 ${shown.minutes}분 ${shown.seconds}초`}
      >
        {overtime && '+'}
        {shown.hours}:{pad(shown.minutes)}:{pad(shown.seconds)}
      </span>
      <StampButton className="cinema__stamp" onStamp={onStamp} />
      <div className="cinema__chips" aria-live="polite">
        {arrived.length === 0 && (
          <span className="cinema__goal">목표보다 {ON_TIME_GRACE_MIN}분 안이면 칼퇴예요</span>
        )}
        {arrived.map((key) => (
          <span key={key} className={`cinema__chip cinema__chip--${key}`}>
            <Icon name={key} size={15} />
            <span className="visually-hidden">{EMOJI_LABEL[key]}</span>
            {people(recent[key] ?? 0)}
          </span>
        ))}
      </div>
    </section>
  );
}

function DoneScreen({ record, streak }: DesignProps) {
  if (!record) return null;
  return (
    <section className="cinema__screen cinema__screen--done">
      <h1 className="cinema__done-title">{record.at} 퇴근</h1>
      <span className="cinema__screen-label">{resultText(record.late)}</span>
      {streak > 1 && <span className="cinema__streak">연속 칼퇴 {streak}일째</span>}
    </section>
  );
}
