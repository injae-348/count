import { EMOJI_KEYS, ON_TIME_GRACE_MIN } from '@shared/messages';
import { resultText } from '../records';
import { pad, people } from '../time';
import {
  Bump,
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

/** 라이트 모드: 밝은 바탕에 카드 세 장. */
export function Clear(props: DesignProps) {
  return (
    <div className="shell clear">
      <header className="clear__top">
        <button type="button" className="clear__pill" onClick={props.onOpenRecords}>
          <Icon name="calendar" size={16} />내 기록
        </button>
        <div className="clear__tools">
          <button type="button" className="clear__pill" onClick={props.onEditTime}>
            <Icon name="clock" size={16} />
            {props.time} 퇴근
          </button>
          <ModeToggle dark={props.dark} onToggle={props.onToggleMode} />
        </div>
      </header>
      {props.done ? <Done {...props} /> : <Waiting {...props} />}
    </div>
  );
}

function Waiting(props: DesignProps) {
  const { left, overtime, connected, here, all, regionName, recent, press, firstTime, onStamp } =
    props;
  const online = here?.online ?? null;
  const arrived = EMOJI_KEYS.filter((key) => (recent[key] ?? 0) > 0);
  const alone = isAlone(props);
  const cheer = cheerLine(props);
  // 목표 시간 전에는 남은 시간을, 지난 뒤에는 흐른 시간을 보여 준다.
  const shown = overtime ?? left;
  const urgent = !overtime && left.totalMs <= 10_000;

  return (
    <>
      <section className="clear__card">
        <span className="clear__label">
          {overtime ? '퇴근 시간이 지났어요. 야근 중' : '퇴근까지 남은 시간'}
        </span>
        <div
          className={overtime ? 'clear__clock clear__clock--over' : 'clear__clock'}
          role="timer"
          aria-label={`${shown.hours}시간 ${shown.minutes}분 ${shown.seconds}초`}
        >
          {overtime && <span>+</span>}
          <span>{pad(shown.hours)}</span>
          <span className="clear__colon">:</span>
          <span>{pad(shown.minutes)}</span>
          <span className="clear__colon">:</span>
          {/* 마지막 10초는 초가 바뀔 때마다 한 번씩 뛴다. */}
          <span
            key={urgent ? shown.seconds : 'steady'}
            className={urgent ? 'clear__seconds bump' : 'clear__seconds'}
          >
            {pad(shown.seconds)}
          </span>
        </div>
        <StampButton className="clear__stamp" onStamp={onStamp} />
        <span className="clear__goal">
          나갈 때 찍어요. 목표보다 {ON_TIME_GRACE_MIN}분 안이면 칼퇴예요.
        </span>
      </section>

      <section className="clear__card clear__card--row">
        <div className="clear__stack">
          <span className="clear__label">{regionName} 방에서 같이 기다리는 사람</span>
          <span className="clear__count">
            {online === null ? (
              '세는 중'
            ) : alone ? (
              '지금은 혼자예요'
            ) : (
              <Bump value={online}>{people(online)}명</Bump>
            )}
          </span>
          {all && all.online > (online ?? 0) ? (
            <span className="clear__ahead">전국 {people(all.online)}명이 기다리는 중</span>
          ) : (
            alone && <span className="clear__ahead">퇴근 시간이 가까워지면 붐벼요</span>
          )}
        </div>
        <span className={connected ? 'clear__live' : 'clear__live clear__live--off'}>
          <span className="clear__dot" />
          {connected ? '실시간' : '다시 연결 중'}
        </span>
      </section>

      {here && all && (
        <section className="clear__card clear__today">
          <div className="clear__stat">
            <span className="clear__label">오늘 퇴근</span>
            <b>
              <Bump value={here.doneToday}>{people(here.doneToday)}명</Bump>
            </b>
            <small>
              칼퇴 {people(here.onTimeToday)}명, 전국 {people(all.doneToday)}명
            </small>
          </div>
          <div className="clear__stat">
            <span className="clear__label">오늘 응원</span>
            <b>{people(here.cheersToday)}개</b>
            <small>전국 {people(all.cheersToday)}개</small>
          </div>
        </section>
      )}

      {alone && arrived.length === 0 && (
        <section className="clear__card clear__card--slim">
          <div className="clear__invite">
            <span className="clear__quiet">링크를 보내 같이 기다려요</span>
            <ShareButton className="clear__share" />
          </div>
        </section>
      )}

      <div className="clear__send">
        {/* 한 줄 자리: 방금 보낸 확인 > 방금 도착한 응원 > 권하는 말 순으로 보여 준다. */}
        <div className="clear__send-line" aria-live="polite">
          {cheer.sent || arrived.length === 0 ? (
            <span
              className={
                cheer.sent ? 'clear__send-label clear__send-label--sent' : 'clear__send-label'
              }
            >
              {cheer.text}
            </span>
          ) : (
            <div className="clear__chips">
              {arrived.map((key) => (
                <span key={key} className={`clear__chip clear__chip--${key}`}>
                  <Icon name={key} size={16} />
                  {people(recent[key] ?? 0)}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="clear__keys">
          {EMOJI_KEYS.map((key, index) => (
            <div key={key} className="clear__key-wrap">
              <CheerButton
                emoji={key}
                className={`clear__key clear__key--${key}`}
                disabled={!connected}
                nudgeDelayMs={firstTime ? index * 90 : null}
                onPress={() => press(key)}
              />
              <span className="clear__key-label">{EMOJI_LABEL[key]}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function Done({ time, record, streak, here, all, regionName, connected }: DesignProps) {
  const online = here?.online ?? null;
  if (!record) return null;
  return (
    <>
      <section className="clear__card clear__card--done">
        <span className="clear__check">
          <Icon name="check" size={38} weight={2.6} />
        </span>
        <h1 className="clear__done-title">{record.at} 퇴근</h1>
        <p className="clear__done-sub">{resultText(record.late)}</p>
        {streak > 1 && <p className="clear__streak">연속 칼퇴 {streak}일째</p>}
      </section>

      <section className="clear__card">
        <span className="clear__label">오늘 {regionName}에서</span>
        <span className="clear__big">
          {record.order === null ? (
            '순번 받는 중'
          ) : (
            <>
              {people(record.order)}
              <small>번째 퇴근</small>
            </>
          )}
        </span>
        {here && all && (
          <span className="clear__ahead">
            지금까지 {regionName} {people(here.doneToday)}명, 전국 {people(all.doneToday)}명이
            퇴근했어요
          </span>
        )}
      </section>

      {connected && online !== null && online > 1 && (
        <section className="clear__card clear__card--row">
          <div className="clear__stack">
            <span className="clear__label">아직 못 나간 사람</span>
            <span className="clear__count clear__count--small">{people(online - 1)}명</span>
          </div>
          <span className="clear__label">조금만 더 힘내요</span>
        </section>
      )}

      <p className="clear__tomorrow">내일 {time}에 다시 만나요</p>
    </>
  );
}
