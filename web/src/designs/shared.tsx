import type { EmojiCounts, EmojiKey, RoomStats } from '@shared/messages';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { StampRecord } from '../records';
import { people, type Remaining } from '../time';

/** 한 번에 도착한 응원 묶음. 내가 누른 것은 mine=true로 바로 만든다. */
export interface Burst {
  id: number;
  at: number;
  counts: EmojiCounts;
  mine: boolean;
}

/** 두 디자인이 똑같이 받는 값. 디자인은 이것을 어떻게 보여 줄지만 정한다. */
export interface DesignProps {
  time: string;
  /** 목표 시간까지 남은 시간. 지났으면 0이다. */
  left: Remaining;
  /** 목표 시간이 지난 뒤 흐른 시간. 아직 안 지났으면 null. */
  overtime: Remaining | null;
  /** 오늘 도장을 찍었으면 true. */
  done: boolean;
  /** 오늘 찍은 도장. 아직 안 찍었으면 null. */
  record: StampRecord | null;
  /** 오늘 도장까지 이어진 연속 칼퇴 일수. */
  streak: number;
  /** 퇴근 도장을 찍는다. */
  onStamp(): void;
  connected: boolean;
  /** 들어와 있는 방(권역)의 이름. 예: '경기·인천' */
  regionName: string;
  /** 내 권역의 숫자(접속자, 오늘 퇴근, 오늘 응원). 아직 모르면 null. */
  here: RoomStats | null;
  /** 전국 합계. 아직 모르면 null. */
  all: RoomStats | null;
  /** 최근 몇 초 동안 도착한 응원 합계. */
  recent: EmojiCounts;
  bursts: Burst[];
  now: number;
  press(key: EmojiKey): void;
  onEditTime(): void;
  /** 내 퇴근 기록 화면을 연다. */
  onOpenRecords(): void;
  /** 라이트 모드와 다크 모드를 바로 오간다. */
  dark: boolean;
  onToggleMode(): void;
  /** 아직 한 번도 응원을 보내 본 적이 없으면 true. 버튼을 눈에 띄게 한다. */
  firstTime: boolean;
}

export const EMOJI_LABEL: Record<EmojiKey, string> = {
  fire: '불끈',
  clap: '박수',
  cry: '눈물',
  coffee: '커피',
  run: '칼퇴',
};

const PATHS: Record<
  EmojiKey | 'clock' | 'check' | 'sun' | 'moon' | 'calendar' | 'back',
  ReactNode
> = {
  fire: (
    <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
  ),
  clap: (
    <>
      <path d="M7 10v12" />
      <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
    </>
  ),
  cry: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9.5h.01" />
      <path d="M15 9.5h.01" />
      <path d="M8.5 16.5c1-1.5 2.2-2 3.5-2s2.5.5 3.5 2" />
      <path d="M9 12v2" />
    </>
  ),
  coffee: (
    <>
      <path d="M10 2v2" />
      <path d="M14 2v2" />
      <path d="M6 2v2" />
      <path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1" />
    </>
  ),
  run: (
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5" />
      <path d="M21 12H9" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  check: <path d="M20 6 9 17l-5-5" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </>
  ),
  moon: <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />,
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4" />
      <path d="M16 3v4" />
      <path d="M3 10h18" />
    </>
  ),
  back: <path d="m15 18-6-6 6-6" />,
};

export function Icon({
  name,
  size = 24,
  weight = 2,
}: {
  name: keyof typeof PATHS;
  size?: number;
  weight?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={weight}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {PATHS[name]}
    </svg>
  );
}

/** 라이트·다크 토글. 누르면 바로 바뀐다. */
export function ModeToggle({ dark, onToggle }: { dark: boolean; onToggle(): void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="다크 모드"
      className="mode-toggle"
      onClick={onToggle}
    >
      <span className="mode-toggle__knob">
        <Icon name={dark ? 'moon' : 'sun'} size={16} weight={2.2} />
      </span>
    </button>
  );
}

const OBJECT_PARTICLE: Record<EmojiKey, string> = {
  fire: '을',
  clap: '를',
  cry: '을',
  coffee: '를',
  run: '를',
};
const SENT_NOTICE_MS = 2500;

/** 응원 버튼 위에 보여 줄 한 줄. 방금 보냈으면 전달됐다는 확인을, 아니면 권하는 말을 돌려준다. */
export function cheerLine({ bursts, now, here }: DesignProps): { text: string; sent: boolean } {
  const mine = [...bursts].reverse().find((burst) => burst.mine && now - burst.at < SENT_NOTICE_MS);
  const key = mine ? emojiKeysOf(mine.counts)[0] : undefined;
  if (!key) return { text: '기다리는 사람들에게 응원을 보내 보세요', sent: false };

  const others = Math.max(0, (here?.online ?? 1) - 1);
  const sentText = `${EMOJI_LABEL[key]}${OBJECT_PARTICLE[key]} 보냈어요.`;
  return {
    text:
      others > 0
        ? `${sentText} 지금 ${people(others)}명이 같이 보고 있어요`
        : `${sentText} 지금은 보는 사람이 없어요`,
    sent: true,
  };
}

function emojiKeysOf(counts: EmojiCounts): EmojiKey[] {
  return (Object.keys(counts) as EmojiKey[]).filter((key) => (counts[key] ?? 0) > 0);
}

/** 지금 이 방에 나 말고 아무도 없는지. */
export function isAlone({ connected, here }: DesignProps): boolean {
  return connected && here !== null && here.online <= 1;
}

/** 방 주소를 공유한다. 공유 창을 못 쓰는 기기에서는 주소를 복사한다. */
export function ShareButton({ className }: { className: string }) {
  const [label, setLabel] = useState('링크 공유하기');

  const share = async () => {
    const url = location.origin;
    const data = { title: '퇴근 카운트다운방', text: '같이 퇴근 기다려요', url };
    try {
      if (navigator.share) {
        await navigator.share(data);
        return;
      }
      await navigator.clipboard.writeText(url);
      setLabel('링크를 복사했어요');
    } catch (error) {
      // 공유 창을 그냥 닫은 경우는 실패가 아니다.
      if ((error as { name?: string }).name === 'AbortError') return;
      setLabel('복사하지 못했어요');
    }
    setTimeout(() => setLabel('링크 공유하기'), 2500);
  };

  return (
    <button type="button" className={className} onClick={share}>
      {label}
    </button>
  );
}

/**
 * 응원 버튼. 누르면 아이콘이 위로 날아오르며 사라진다(보냈다는 확인).
 * 날아가는 아이콘은 동시에 몇 개만 두고, 끝나면 바로 지운다.
 */
export function CheerButton({
  emoji,
  className,
  disabled,
  nudgeDelayMs,
  onPress,
}: {
  emoji: EmojiKey;
  className: string;
  disabled: boolean;
  /** 처음 온 사람에게 들썩여 보여 줄 때의 지연. 들썩이지 않으려면 null. */
  nudgeDelayMs: number | null;
  onPress(): void;
}) {
  const [flyers, setFlyers] = useState<number[]>([]);
  const nextId = useRef(0);

  return (
    <button
      type="button"
      className={nudgeDelayMs === null ? className : `${className} nudge`}
      style={nudgeDelayMs === null ? undefined : { animationDelay: `${nudgeDelayMs}ms` }}
      aria-label={`${EMOJI_LABEL[emoji]} 보내기`}
      disabled={disabled}
      onClick={() => {
        onPress();
        setFlyers((current) => [...current.slice(-3), nextId.current++]);
      }}
    >
      <Icon name={emoji} size={26} />
      {flyers.map((id) => (
        <span
          key={id}
          className="flyer"
          aria-hidden="true"
          onAnimationEnd={() => setFlyers((current) => current.filter((item) => item !== id))}
        >
          <Icon name={emoji} size={26} />
        </span>
      ))}
    </button>
  );
}

/** 숫자가 바뀌는 순간에만 한 번 살짝 커졌다 돌아온다. 처음 나타날 때는 움직이지 않는다. */
export function Bump({ value, children }: { value: number | string; children: ReactNode }) {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
  }, []);
  return (
    <span key={value} className={mounted.current ? 'bump' : undefined}>
      {children}
    </span>
  );
}

const ARMED_MS = 3000;

/**
 * 퇴근 도장 버튼. 하루에 한 번이고 취소가 없어서, 실수로 누르지 않도록 두 번 눌러야 찍힌다.
 * 첫 번째로 누르면 잠깐 준비 상태가 되고, 그동안 한 번 더 누르면 찍힌다.
 */
export function StampButton({ className, onStamp }: { className: string; onStamp(): void }) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), ARMED_MS);
    return () => clearTimeout(timer);
  }, [armed]);

  return (
    <button
      type="button"
      className={armed ? `${className} ${className}--armed` : className}
      onClick={() => (armed ? onStamp() : setArmed(true))}
    >
      {armed ? '한 번 더 누르면 찍혀요' : '퇴근 도장 찍기'}
    </button>
  );
}
