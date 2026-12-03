import { regionName } from '@shared/regions';
import { useState } from 'react';
import { Icon } from './designs/shared';
import {
  dateKey,
  grassLevel,
  grassWeeks,
  isOnTime,
  loadRecords,
  minutesText,
  resultText,
  type StampRecord,
  summarize,
} from './records';
import { people } from './time';

const WEEKS = 13; // 최근 석 달
const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];

/** 'YYYY-MM-DD'를 '12월 3일(목)'처럼. */
function dayText(date: string): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const weekday = WEEKDAYS[(new Date(year, month - 1, day).getDay() + 6) % 7];
  return `${month}월 ${day}일(${weekday})`;
}

/** 내 퇴근 기록: 요약 숫자와, 날마다 한 칸씩 칠해지는 잔디. 기록은 이 기기에만 있다. */
export function Records({ onClose }: { onClose: () => void }) {
  const [records] = useState(loadRecords);
  const today = dateKey();
  const [picked, setPicked] = useState<string | null>(records[today] ? today : null);

  const summary = summarize(records);
  const weeks = grassWeeks(WEEKS);
  const total = Object.keys(records).length;
  const pickedRecord = picked ? records[picked] : undefined;

  return (
    <div className="shell records">
      <header className="records__top">
        <button type="button" className="records__back" onClick={onClose}>
          <Icon name="back" size={18} />
          돌아가기
        </button>
      </header>

      <h1 className="records__title">내 퇴근 기록</h1>

      <dl className="records__summary">
        <div>
          <dt>이번 달 칼퇴</dt>
          <dd>
            {summary.onTimeThisMonth}일<small>도장 {summary.stampsThisMonth}일 중</small>
          </dd>
        </div>
        <div>
          <dt>연속 칼퇴</dt>
          <dd>
            {summary.streak}일<small>{summary.streak > 0 ? '이어 가는 중' : '다시 시작해요'}</small>
          </dd>
        </div>
        <div>
          <dt>이번 달 야근</dt>
          <dd>
            {summary.overtimeThisMonth > 0 ? minutesText(summary.overtimeThisMonth) : '없음'}
            <small>늦은 시간 합계</small>
          </dd>
        </div>
      </dl>

      <section className="records__card">
        <span className="records__label">최근 석 달</span>
        <div className="grass">
          <div className="grass__days" aria-hidden="true">
            {WEEKDAYS.map((name, index) => (
              <span key={name}>{index % 2 === 0 ? name : ''}</span>
            ))}
          </div>
          {weeks.map((week) => (
            <div key={week.find(Boolean) ?? 'empty'} className="grass__week">
              {week.map((date, index) =>
                date === null ? (
                  // biome-ignore lint/suspicious/noArrayIndexKey: 요일 자리가 곧 키다.
                  <span key={index} className="grass__cell grass__cell--none" />
                ) : (
                  <button
                    key={date}
                    type="button"
                    className={`grass__cell grass__cell--level${grassLevel(records[date])}${
                      date === today ? ' grass__cell--today' : ''
                    }`}
                    aria-pressed={date === picked}
                    aria-label={cellLabel(date, records[date])}
                    onClick={() => setPicked(date)}
                  />
                ),
              )}
            </div>
          ))}
        </div>
        <div className="grass__legend" aria-hidden="true">
          <span>
            <i className="grass__cell grass__cell--level0" />
            도장 없음
          </span>
          <span>
            <i className="grass__cell grass__cell--level1" />
            <i className="grass__cell grass__cell--level2" />
            <i className="grass__cell grass__cell--level3" />
            야근(길수록 옅게)
          </span>
          <span>
            <i className="grass__cell grass__cell--level4" />
            칼퇴
          </span>
        </div>
      </section>

      <section className="records__card" aria-live="polite">
        {total === 0 ? (
          <p className="records__empty">
            아직 도장이 없어요. 퇴근할 때 첫 도장을 찍으면 여기에 한 칸씩 쌓여요.
          </p>
        ) : picked === null ? (
          <p className="records__empty">칸을 누르면 그날의 기록이 보여요.</p>
        ) : pickedRecord ? (
          <>
            <span className="records__label">{dayText(pickedRecord.date)}</span>
            <strong className="records__day">{pickedRecord.at} 퇴근</strong>
            <span className="records__detail">{resultText(pickedRecord.late)}</span>
            <span className="records__detail">
              목표 {pickedRecord.target}, {regionName(pickedRecord.region)} 방
              {pickedRecord.order !== null && `에서 ${people(pickedRecord.order)}번째`}
            </span>
          </>
        ) : (
          <>
            <span className="records__label">{dayText(picked)}</span>
            <span className="records__detail">이날은 도장을 찍지 않았어요.</span>
          </>
        )}
      </section>

      <p className="records__note">기록은 이 기기에만 저장돼요.</p>
    </div>
  );
}

function cellLabel(date: string, record: StampRecord | undefined): string {
  if (!record) return `${dayText(date)} 도장 없음`;
  return `${dayText(date)} ${record.at} 퇴근, ${isOnTime(record.late) ? '칼퇴' : `${minutesText(record.late)} 야근`}`;
}
