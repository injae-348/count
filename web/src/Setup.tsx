import { type FormEvent, useState } from 'react';

const QUICK_TIMES = ['17:00', '17:30', '18:00', '18:30', '19:00'];

// 지금 고른 모드의 색을 따른다(base.css의 --setup-* 변수).

export function TimeSetup({
  initial,
  onChoose,
  onCancel,
}: {
  initial: string;
  onChoose: (time: string) => void;
  onCancel?: () => void;
}) {
  const [value, setValue] = useState(initial);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (/^\d{2}:\d{2}$/.test(value)) onChoose(value);
  };

  return (
    <form className="shell setup" onSubmit={submit}>
      <h1 className="setup__title">
        몇 시에
        <br />
        퇴근하세요?
      </h1>
      <p className="setup__note">이 기기에만 저장돼요. 나중에 언제든 바꿀 수 있어요.</p>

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
      </div>

      <div className="setup__actions">
        <button type="submit" className="setup__primary">
          {value}에 퇴근하기
        </button>
        {onCancel && (
          <button type="button" className="setup__secondary" onClick={onCancel}>
            그대로 두기
          </button>
        )}
      </div>
    </form>
  );
}
