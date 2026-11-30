import { EMOJI_KEYS } from '@shared/messages';
import { pad, people } from '../time';
import { type DesignProps, EMOJI_LABEL, Icon, ModeToggle } from './shared';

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

function Waiting({ left, online, connected, doneToday, recent, press }: DesignProps) {
  const arrived = EMOJI_KEYS.filter((key) => (recent[key] ?? 0) > 0);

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
          <span className="clear__seconds">{pad(left.seconds)}</span>
        </div>
      </section>

      <section className="clear__card clear__card--row">
        <div className="clear__stack">
          <span className="clear__label">지금 같이 기다리는 사람</span>
          <span className="clear__count">
            {online === null ? '세는 중' : `${people(online)}명`}
          </span>
          {doneToday !== null && doneToday > 0 && (
            <span className="clear__ahead">오늘 {people(doneToday)}명이 먼저 퇴근했어요</span>
          )}
        </div>
        <span className={connected ? 'clear__live' : 'clear__live clear__live--off'}>
          <span className="clear__dot" />
          {connected ? '실시간' : '다시 연결 중'}
        </span>
      </section>

      <section className="clear__card" aria-live="polite">
        <span className="clear__label">방금 도착한 응원</span>
        {arrived.length === 0 ? (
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
        <span className="clear__send-label">응원 보내기</span>
        <div className="clear__keys">
          {EMOJI_KEYS.map((key) => (
            <div key={key} className="clear__key-wrap">
              <button
                type="button"
                className={`clear__key clear__key--${key}`}
                aria-label={`${EMOJI_LABEL[key]} 보내기`}
                disabled={!connected}
                onClick={() => press(key)}
              >
                <Icon name={key} size={26} />
              </button>
              <span className="clear__key-label">{EMOJI_LABEL[key]}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function Done({ time, doneToday, online, connected }: DesignProps) {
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
        <span className="clear__label">오늘 같이 퇴근한 사람</span>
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
