import { EMOJI_KEYS, type EmojiCounts, type EmojiKey } from '@shared/messages';
import { regionName, regionOfSido, type SidoId } from '@shared/regions';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Cinema } from './designs/Cinema';
import { Clear } from './designs/Clear';
import type { Burst, DesignProps } from './designs/shared';
import { Records } from './RecordsScreen';
import {
  clockText,
  dateKey,
  loadRecords,
  type StampRecord,
  saveRecord,
  summarize,
  todayRecord,
} from './records';
import { TimeSetup } from './Setup';
import {
  type Design,
  elapsed,
  hasCheered,
  lateMinutes,
  loadDesign,
  loadSido,
  loadTime,
  markCheered,
  remaining,
  saveDesign,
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
  const [showRecords, setShowRecords] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [bursts, setBursts] = useState<Burst[]>([]);
  const [firstTime, setFirstTime] = useState(() => !hasCheered());
  const [record, setRecord] = useState<StampRecord | null>(todayRecord);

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
  // 목표 시간이 지나도 자동으로 끝나지 않는다. 도장을 찍을 때까지 야근 시간이 올라간다.
  const overtime = time ? elapsed(time, new Date(now)) : null;
  // 날짜가 바뀌면 어제 도장은 오늘 것이 아니다.
  const stamped = record && record.date === dateKey(new Date(now)) ? record : null;

  // 연속 칼퇴는 도장이 바뀔 때만 다시 센다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: record가 바뀌면 기기 기록도 바뀐 것이다.
  const streak = useMemo(() => summarize(loadRecords()).streak, [record]);

  const stamp = useCallback(() => {
    if (!time || !sido || todayRecord()) return;
    const at = new Date();
    const fresh: StampRecord = {
      date: dateKey(at),
      target: time,
      at: clockText(at),
      late: lateMinutes(time, at),
      region: regionOfSido(sido),
      order: null,
    };
    saveRecord(fresh);
    setRecord(fresh);
    room.sendDone(fresh.late);
  }, [time, sido, room.sendDone]);

  // 서버가 순번을 알려 주면 오늘 기록에 채운다.
  useEffect(() => {
    if (room.doneOrder === null) return;
    const current = todayRecord();
    if (!current || current.order !== null) return;
    const filled = { ...current, order: room.doneOrder };
    saveRecord(filled);
    setRecord(filled);
  }, [room.doneOrder]);

  // 도장은 찍었는데 순번을 못 받은 채 닫았다면, 다시 열었을 때 한 번 더 보낸다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 처음 한 번만 확인한다.
  useEffect(() => {
    const current = todayRecord();
    if (current && current.order === null) room.sendDone(current.late);
  }, []);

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

  if (showRecords)
    return (
      <Records
        onClose={() => {
          // 기록을 가져왔을 수 있으니 오늘 도장을 다시 읽는다.
          setRecord(todayRecord());
          setShowRecords(false);
        }}
      />
    );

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
    overtime,
    done: stamped !== null,
    record: stamped,
    streak,
    onStamp: stamp,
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
    onOpenRecords: () => setShowRecords(true),
    dark: design === 'cinema',
    onToggleMode: () => {
      const next: Design = design === 'cinema' ? 'clear' : 'cinema';
      saveDesign(next);
      setDesign(next);
    },
  };

  return design === 'cinema' ? <Cinema {...props} /> : <Clear {...props} />;
}
