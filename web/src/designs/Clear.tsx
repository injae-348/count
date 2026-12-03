import { EMOJI_KEYS } from '@shared/messages';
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
} from './shared';

/** 라이트 모드: 밝은 바탕에 카드 세 장. */
export function Clear(props: DesignProps) {
  return (
    <div className="shell clear">
      <header className="clear__top">
        <span className="clear__title">퇴근 카운트다운방</span>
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
  const { left, connected, here, all, regionName, recent, press, firstTime } = props;
  const online = here?.online ?? null;
  const arrived = EMOJI_KEYS.filter((key) => (recent[key] ?? 0) > 0);
  const alone = isAlone(props);
  const cheer = cheerLine(props);

  return (
    <>
      <section className="clear__card">
        <span className="clear__label">퇴근까지 남은 시간</span>
        <div
          className="clear__clock"
          role="timer"
          aria-label={`${left.hours}시간 ${left.minutes}분 ${left.seconds}초`}
        >
          <span>{pad(left.hours)}</span>
          <span className="clear__colon">:</span>
          <span>{pad(left.minutes)}</span>
          <span className="clear__colon">:</span>
          {/* 마지막 10초는 초가 바뀔 때마다 한 번씩 뛴다. */}
          <span
            key={left.totalMs <= 10_000 ? left.seconds : 'steady'}
            className={left.totalMs <= 10_000 ? 'clear__seconds bump' : 'clear__seconds'}
          >
            {pad(left.seconds)}
          </span>
        </div>
        <span className="clear__goal">0이 되면 오늘 퇴근한 사람들과 같이 퇴근해요</span>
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
            <small>전국 {people(all.doneToday)}명</small>
          </div>
          <div className="clear__stat">
            <span className="clear__label">오늘 응원</span>
            <b>{people(here.cheersToday)}개</b>
            <small>전국 {people(all.cheersToday)}개</small>
          </div>
        </section>
      )}

      <section className="clear__card" aria-live="polite">
        <span className="clear__label">
          {alone && arrived.length === 0 ? '동료 부르기' : '방금 도착한 응원'}
        </span>
        {arrived.length === 0 && alone ? (
          <div className="clear__invite">
            <span className="clear__quiet">링크를 보내 같이 기다려요</span>
            <ShareButton className="clear__share" />
          </div>
        ) : arrived.length === 0 ? (
          <span className="clear__quiet">아직 조용해요. 먼저 보내 볼까요?</span>
        ) : (
          <div className="clear__chips">
            {arrived.map((key) => (
              <span key={key} className={`clear__chip clear__chip--${key}`}>
                <Icon name={key} size={16} />
                {EMOJI_LABEL[key]} {people(recent[key] ?? 0)}
              </span>
            ))}
          </div>
        )}
      </section>

      <div className="clear__send">
        <span
          className={cheer.sent ? 'clear__send-label clear__send-label--sent' : 'clear__send-label'}
          aria-live="polite"
        >
          {cheer.text}
        </span>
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

function Done({ time, here, all, regionName, connected }: DesignProps) {
  const doneToday = here?.doneToday ?? null;
  const online = here?.online ?? null;
  return (
    <>
      <section className="clear__card clear__card--done">
        <span className="clear__check">
          <Icon name="check" size={38} weight={2.6} />
        </span>
        <h1 className="clear__done-title">퇴근했어요</h1>
        <p className="clear__done-sub">오늘도 고생 많았어요.</p>
      </section>

      <section className="clear__card">
        <span className="clear__label">오늘 {regionName}에서 같이 퇴근한 사람</span>
        <span className="clear__big">
          {doneToday === null ? (
            '세는 중'
          ) : (
            <>
              {people(doneToday)}
              <small>명</small>
            </>
          )}
        </span>
        {all && (
          <span className="clear__ahead">전국에서는 {people(all.doneToday)}명이 퇴근했어요</span>
        )}
      </section>

      {connected && online !== null && online > 1 && (
        <section className="clear__card clear__card--row">
          <div className="clear__stack">
            <span className="clear__label">아직 기다리는 사람</span>
            <span className="clear__count clear__count--small">{people(online - 1)}명</span>
          </div>
          <span className="clear__label">조금만 더 힘내요</span>
        </section>
      )}

      <p className="clear__tomorrow">내일 {time}에 다시 만나요</p>
    </>
  );
}
