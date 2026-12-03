// k6 부하 테스트: 한 방에 여러 명이 접속해 기다리면서 가끔 이모지를 누르는 상황.
//
// 실행 예: k6 run -e WS_URL=ws://localhost:3000/ws -e VUS=100 loadtest/room.js
// 설정은 모두 -e 로 바꾼다(아래 기본값 참고).

import { check } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';
import { WebSocket } from 'k6/websockets';

const WS_URL = __ENV.WS_URL || 'ws://localhost:3000/ws';
const ORIGIN = __ENV.ORIGIN || ''; // 서버에 ALLOWED_ORIGINS를 설정했다면 그중 하나를 넣는다.
const VUS = Number(__ENV.VUS || 100); // 동시 접속자 수
const RAMP = __ENV.RAMP || '30s'; // 목표 인원까지 늘리는 시간
const HOLD = __ENV.HOLD || '1m'; // 목표 인원을 유지하는 시간
const SESSION_S = Number(__ENV.SESSION_S || 30); // 한 사람이 머무는 시간(초)
const EMOJI_EVERY_S = Number(__ENV.EMOJI_EVERY_S || 3); // 한 사람이 이모지를 누르는 평균 간격(초)
const DONE_RATIO = Number(__ENV.DONE_RATIO || 0); // 나갈 때 '퇴근 완료'를 보내는 비율(0~1). DB에 기록이 남는다.

const EMOJIS = ['fire', 'clap', 'cry', 'coffee', 'run'];
// 접속할 때 고르는 시도. 인구가 많은 곳에 더 몰리도록 서울과 경기를 여러 번 넣었다.
const SIDOS = (
  __ENV.SIDOS ||
  'seoul,seoul,seoul,gyeonggi,gyeonggi,gyeonggi,incheon,busan,daegu,daejeon,gwangju,gangwon,jeju'
).split(',');
const isStats = (s) =>
  s &&
  Number.isInteger(s.online) &&
  Number.isInteger(s.doneToday) &&
  Number.isInteger(s.onTimeToday) &&
  s.onTimeToday <= s.doneToday &&
  Number.isInteger(s.cheersToday);

const connectOk = new Rate('room_connect_ok'); // 접속 성공률
const droppedEarly = new Rate('room_dropped_early'); // 서버 쪽에서 먼저 끊긴 비율
const helloMs = new Trend('room_hello_ms', true); // 접속 시작 → hello 수신
const tickGapMs = new Trend('room_tick_gap_ms', true); // 연속한 tick 사이 간격(약 1초 이상이어야 함)
const doneMs = new Trend('room_done_ms', true); // done 전송 → 응답
const ticksReceived = new Counter('room_ticks_received');
const emojisSent = new Counter('room_emojis_sent');
const badMessages = new Counter('room_bad_messages'); // 형식이 어긋난 메시지

export const options = {
  scenarios: {
    room: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: RAMP, target: VUS },
        { duration: HOLD, target: VUS },
        { duration: '10s', target: 0 },
      ],
      gracefulRampDown: `${SESSION_S + 5}s`,
      gracefulStop: `${SESSION_S + 5}s`,
    },
  },
  thresholds: {
    room_connect_ok: ['rate>0.99'],
    room_dropped_early: ['rate<0.01'],
    room_hello_ms: ['p(95)<1000'],
    room_bad_messages: ['count==0'],
  },
};

// 한 번의 반복 = 한 사람의 접속 한 번. 소켓이 닫히면 반복이 끝나고 다시 접속한다.
export default function () {
  const startedAt = Date.now();
  const params = ORIGIN ? { headers: { Origin: ORIGIN } } : {};
  const sido = SIDOS[Math.floor(Math.random() * SIDOS.length)];
  const ws = new WebSocket(`${WS_URL}?sido=${sido}`, null, params);

  let opened = false;
  let leaving = false;
  let lastTickAt = 0;
  let doneSentAt = 0;
  let emojiTimer;
  let leaveTimer;

  ws.onopen = () => {
    opened = true;
    connectOk.add(true);

    // 사람마다 누르는 시점이 겹치지 않게 간격을 0.5~1.5배로 흩는다.
    const pressEmoji = () => {
      ws.send(JSON.stringify({ t: 'emoji', e: EMOJIS[Math.floor(Math.random() * EMOJIS.length)] }));
      emojisSent.add(1);
      emojiTimer = setTimeout(pressEmoji, EMOJI_EVERY_S * 1000 * (0.5 + Math.random()));
    };
    emojiTimer = setTimeout(pressEmoji, EMOJI_EVERY_S * 1000 * Math.random());

    leaveTimer = setTimeout(
      () => {
        leaving = true;
        clearTimeout(emojiTimer);
        if (Math.random() < DONE_RATIO) {
          doneSentAt = Date.now();
          // 일찍 나온 사람부터 한 시간 야근한 사람까지 섞는다.
          ws.send(JSON.stringify({ t: 'done', late: Math.floor(Math.random() * 75) - 15 }));
          setTimeout(() => ws.close(), 1000); // 응답을 받을 시간을 준다.
        } else {
          ws.close();
        }
      },
      SESSION_S * 1000 * (0.8 + Math.random() * 0.4),
    );
  };

  ws.onmessage = (event) => {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      badMessages.add(1);
      return;
    }
    const now = Date.now();
    if (message.t === 'hello') {
      helloMs.add(now - startedAt);
      if (
        !check(message, {
          'hello: 권역과 전국 숫자가 온다': (m) =>
            isStats(m.here) &&
            isStats(m.all) &&
            m.here.online >= 1 &&
            m.all.online >= m.here.online,
        })
      )
        badMessages.add(1);
    } else if (message.t === 'tick') {
      ticksReceived.add(1);
      if (lastTickAt) tickGapMs.add(now - lastTickAt);
      lastTickAt = now;
      const ok = check(message, {
        'tick: 숫자만 온다': (m) =>
          isStats(m.here) &&
          isStats(m.all) &&
          Object.entries(m.emojis).every(([k, v]) => EMOJIS.includes(k) && Number.isInteger(v)),
      });
      if (!ok) badMessages.add(1);
    } else if (message.t === 'done') {
      if (doneSentAt) doneMs.add(now - doneSentAt);
    } else {
      badMessages.add(1);
    }
  };

  ws.onerror = () => {
    if (!opened) connectOk.add(false);
  };

  ws.onclose = () => {
    clearTimeout(emojiTimer);
    clearTimeout(leaveTimer);
    if (opened) droppedEarly.add(!leaving);
  };
}
