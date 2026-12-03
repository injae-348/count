import { EMOJI_KEYS, type EmojiCounts, type EmojiKey } from '@shared/messages';
import { regionName, regionOfSido, type SidoId } from '@shared/regions';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Cinema } from './designs/Cinema';
import { Clear } from './designs/Clear';
import type { Burst, DesignProps } from './designs/shared';
import { TimeSetup } from './Setup';
import {
  type Design,
  hasCheered,
  loadDesign,
  loadDoneCount,
  loadSido,
  loadTime,
  markCheered,
  remaining,
  saveDesign,
  saveDoneCount,
  saveSido,
  saveTime,
} from './time';
import { useRoom } from './useRoom';

const RECENT_MS = 3000; // '방금 도착한 응원'으로 보여 주는 시간
const THEME_COLOR: Record<Design, string> = { clear: '#F3F5F8', cinema: '#15173A' };

/** 처음에는 기기의 다크 모드 설정을 따른다. 토글로 바꾸면 그 선택을 기억한다. */
function systemDesign(): Design {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'cinema' : 'clear';
}

export function App() {
  const [time, setTime] = useState<string | null>(loadTime);
  const [sido, setSido] = useState<SidoId | null>(loadSido);
  const [design, setDesign] = useState<Design>(() => loadDesign() ?? systemDesign());
  const [editingTime, setEditingTime] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [bursts, setBursts] = useState<Burst[]>([]);
  const [firstTime, setFirstTime] = useState(() => !hasCheered());

  const nextId = useRef(0);
  const ownPending = useRef<Partial<Record<EmojiKey, number>>>({});

  // 내가 누른 것은 바로 보여 줬으니, 서버가 돌려준 묶음에서 그만큼은 뺀다.
  const onEmojis = useCallback((counts: EmojiCounts) => {
    const others: EmojiCounts = {};
    for (const key of EMOJI_KEYS) {
      const total = counts[key] ?? 0;
      const mine = Math.min(ownPending.current[key] ?? 0, total);
      ownPending.current[key] = (ownPending.current[key] ?? 0) - mine;
      if (total - mine > 0) others[key] = total - mine;
    }
    if (Object.keys(others).length > 0) {
      setBursts((current) => [
        ...current,
        { id: nextId.current++, at: Date.now(), counts: others, mine: false },
      ]);
    }
  }, []);

  const room = useRoom(sido, onEmojis);

  useEffect(() => {
    const timer = setInterval(() => {
      const at = Date.now();
      setNow(at);
      setBursts((current) =>
        current.some((burst) => at - burst.at > RECENT_MS)
          ? current.filter((burst) => at - burst.at <= RECENT_MS)
          : current,
      );
    }, 250);
    return () => clearInterval(timer);
  }, []);

  const left = time ? remaining(time, new Date(now)) : null;
  const done = left !== null && left.totalMs === 0;

  // 퇴근 시간이 되면 하루에 한 번만 퇴근 완료를 보낸다.
  useEffect(() => {
    if (done && loadDoneCount() === null) room.sendDone();
  }, [done, room.sendDone]);

  // 기록됐다는 응답을 받으면 오늘은 다시 보내지 않도록 기기에 남긴다.
  useEffect(() => {
    if (room.doneAcked && room.here) saveDoneCount(room.here.doneToday);
  }, [room.doneAcked, room.here]);

  useEffect(() => {
    document.documentElement.dataset.design = design;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', THEME_COLOR[design]);
  }, [design]);

  const press = useCallback(
    (key: EmojiKey) => {
      if (!room.sendEmoji(key)) return;
      ownPending.current[key] = (ownPending.current[key] ?? 0) + 1;
      markCheered();
      setFirstTime(false);
      setBursts((current) => [
        ...current,
        { id: nextId.current++, at: Date.now(), counts: { [key]: 1 }, mine: true },
      ]);
    },
    [room.sendEmoji],
  );

  if (!time || !left || !sido || editingTime) {
    return (
      <TimeSetup
        initialTime={time ?? '18:00'}
        initialSido={sido}
        onChoose={(nextTime, nextSido) => {
          saveTime(nextTime);
          saveSido(nextSido);
          setTime(nextTime);
          setSido(nextSido);
          setEditingTime(false);
        }}
        onCancel={time && sido ? () => setEditingTime(false) : undefined}
      />
    );
  }

  const recent: EmojiCounts = {};
  for (const burst of bursts) {
    for (const key of EMOJI_KEYS) {
      const value = burst.counts[key] ?? 0;
      if (value > 0) recent[key] = (recent[key] ?? 0) + value;
    }
  }

  const props: DesignProps = {
    time,
    left,
    done,
    connected: room.connected,
    regionName: regionName(room.region ?? regionOfSido(sido)),
    here: room.here,
    all: room.all,
    recent,
    bursts,
    now,
    press,
    firstTime,
    onEditTime: () => setEditingTime(true),
    dark: design === 'cinema',
    onToggleMode: () => {
      const next: Design = design === 'cinema' ? 'clear' : 'cinema';
      saveDesign(next);
      setDesign(next);
    },
  };

  return design === 'cinema' ? <Cinema {...props} /> : <Clear {...props} />;
}
