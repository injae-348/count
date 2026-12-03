import { regionName } from '@shared/regions';
import { type ChangeEvent, useState } from 'react';
import { Icon } from './designs/shared';
import {
  backupCode,
  dateKey,
  exportBackup,
  grassLevel,
  grassWeeks,
  importBackup,
  isOnTime,
  loadRecords,
  MAX_BACKUP_CHARS,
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
  const [records, setRecords] = useState(loadRecords);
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

      <Backup hasRecords={total > 0} onImported={() => setRecords(loadRecords())} />

      <p className="records__note">
        기록은 이 기기에만 저장돼요. 기기를 바꿀 때는 위에서 옮겨 주세요.
      </p>
    </div>
  );
}

function cellLabel(date: string, record: StampRecord | undefined): string {
  if (!record) return `${dayText(date)} 도장 없음`;
  return `${dayText(date)} ${record.at} 퇴근, ${isOnTime(record.late) ? '칼퇴' : `${minutesText(record.late)} 야근`}`;
}

/**
 * 백업과 이전. 내보내기는 파일 저장과 코드 복사 두 가지, 가져오기는 파일 고르기와 코드 붙여 넣기 두 가지다.
 * 코드 방식은 앱 안 브라우저처럼 파일을 쓰기 어려운 환경을 위한 것이다.
 */
function Backup({ hasRecords, onImported }: { hasRecords: boolean; onImported: () => void }) {
  const [code, setCode] = useState('');
  const [status, setStatus] = useState('');

  const saveFile = () => {
    const url = URL.createObjectURL(new Blob([exportBackup()], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `퇴근기록-${dateKey()}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setStatus('파일로 저장했어요. 새 기기로 옮긴 뒤 가져오기에서 골라 주세요.');
  };

  const copyCode = async () => {
    const text = backupCode();
    try {
      await navigator.clipboard.writeText(text);
      setStatus('백업 코드를 복사했어요. 새 기기의 가져오기 칸에 붙여 넣어 주세요.');
    } catch {
      // 복사가 막힌 환경에서는 직접 복사할 수 있게 칸에 넣어 준다.
      setCode(text);
      setStatus('자동 복사가 안 돼서 아래 칸에 넣었어요. 직접 복사해 주세요.');
    }
  };

  const bringIn = (text: string) => {
    const result = importBackup(text);
    if (!result) {
      setStatus('알아볼 수 없는 백업이에요. 이 앱에서 내보낸 파일이나 코드인지 확인해 주세요.');
      return;
    }
    setCode('');
    onImported();
    setStatus(
      result.added === 0 && result.kept === 0
        ? '가져올 수 있는 기록이 없어요. 백업 내용이 비었거나 형식이 맞지 않아요.'
        : result.added === 0
          ? `새로 가져올 기록이 없어요. ${result.kept}일은 이미 이 기기에 있어요.`
          : result.kept === 0
            ? `${result.added}일의 기록을 가져왔어요.`
            : `${result.added}일의 기록을 가져왔어요. ${result.kept}일은 이미 있어서 그대로 뒀어요.`,
    );
  };

  const pickFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // 같은 파일을 다시 골라도 반응하게 한다.
    if (!file) return;
    if (file.size > MAX_BACKUP_CHARS) {
      setStatus('파일이 너무 커요. 이 앱에서 내보낸 백업 파일인지 확인해 주세요.');
      return;
    }
    bringIn(await file.text());
  };

  return (
    <details className="records__card backup">
      <summary className="backup__summary">백업과 기기 옮기기</summary>
      <div className="backup__body">
        <span className="records__label">내보내기</span>
        <div className="backup__row">
          <button
            type="button"
            className="backup__button"
            disabled={!hasRecords}
            onClick={saveFile}
          >
            파일로 저장
          </button>
          <button
            type="button"
            className="backup__button"
            disabled={!hasRecords}
            onClick={copyCode}
          >
            코드 복사
          </button>
        </div>

        <span className="records__label">가져오기</span>
        <label className="backup__button backup__file">
          백업 파일 고르기
          <input type="file" accept="application/json,.json" onChange={pickFile} />
        </label>
        <textarea
          className="backup__code"
          aria-label="백업 코드"
          placeholder="또는 백업 코드를 여기에 붙여 넣으세요"
          rows={3}
          value={code}
          onChange={(event) => setCode(event.target.value)}
        />
        <button
          type="button"
          className="backup__button backup__button--main"
          disabled={code.trim().length === 0}
          onClick={() => bringIn(code)}
        >
          코드로 가져오기
        </button>

        <p className="backup__status" aria-live="polite">
          {status || '같은 날짜가 이미 있으면 이 기기의 기록을 그대로 둬요.'}
        </p>
      </div>
    </details>
  );
}
