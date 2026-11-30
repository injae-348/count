import type { EmojiCounts, EmojiKey } from '@shared/messages';
import type { ReactNode } from 'react';
import type { Remaining } from '../time';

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
  left: Remaining;
  done: boolean;
  /** 같이 기다리는 사람 수. 아직 모르면 null. */
  online: number | null;
  connected: boolean;
  /** 오늘 퇴근한 사람 수. 아직 모르면 null. */
  doneToday: number | null;
  /** 최근 몇 초 동안 도착한 응원 합계. */
  recent: EmojiCounts;
  bursts: Burst[];
  now: number;
  press(key: EmojiKey): void;
  onEditTime(): void;
  /** 라이트 모드와 다크 모드를 바로 오간다. */
  dark: boolean;
  onToggleMode(): void;
}

export const EMOJI_LABEL: Record<EmojiKey, string> = {
  fire: '불끈',
  clap: '박수',
  cry: '눈물',
  coffee: '커피',
  run: '칼퇴',
};

const PATHS: Record<EmojiKey | 'clock' | 'check' | 'sun' | 'moon', ReactNode> = {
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
