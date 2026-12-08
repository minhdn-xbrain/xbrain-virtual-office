import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { officeBusinessTime } from '../app/officeBusinessClock';
import { createDefaultOfficeWorldState } from '../../shared/world/persistenceDefaults';
import { isOfficeWorld } from '../infrastructure/persistence/officeSaveValidation';
import { LEADERBOARD_LIMIT } from '../kernel/types/activity';
import { getIsoWeekKey, getLocalDateKey } from '../kernel/types/dateKeys';
import {
  createSeededNpcLeaderboards,
  mergeLeaderboardScore,
  isLeaderboardWindowObserved,
  readLeaderboardPeriod,
  recordPeriodLeaderboardScore,
} from '../modules/activities/minigames/domain/leaderboard';
import { LeaderboardPanel } from '../modules/activities/minigames/ui/LeaderboardPanel';

const zone = 'Asia/Ho_Chi_Minh';
const today = Date.UTC(2026, 11, 7, 3);
const old = Date.UTC(2026, 11, 5, 3);
const list = (rows: readonly { playerId: string; score: number }[]) =>
  rows.map(({ playerId, score }) => [playerId, score]);

test('current windows include a lower new best and a lifetime nonqualifier without rewriting lifetime', () => {
  const legacy = createSeededNpcLeaderboards(false);
  for (let i = 0; i < 11; i++) {
    legacy.snake = mergeLeaderboardScore(legacy.snake, `p${i + 1}`, `Player ${i + 1}`, 300 - i, old + i);
  }
  const composedLifetime = {
    ...legacy,
    snake: mergeLeaderboardScore(
      mergeLeaderboardScore(legacy.snake, 'p1', 'Player 1', 100, today),
      'p11',
      'Player 11',
      95,
      today + 1,
    ),
  };
  assert.deepEqual(composedLifetime, legacy, 'original lifetime score, order, and timestamps must remain unchanged');
  const period = recordPeriodLeaderboardScore(
    recordPeriodLeaderboardScore(undefined, 'snake', 'p1', 'Player 1', 100, today, zone),
    'snake',
    'p11',
    'Player 11',
    95,
    today + 1,
    zone,
  );
  assert.deepEqual(list(readLeaderboardPeriod(legacy, period, 'today', 'snake', today + 1, zone)), [
    ['p1', 100],
    ['p11', 95],
  ]);
  assert.deepEqual(list(readLeaderboardPeriod(legacy, period, 'week', 'snake', today + 1, zone)), [
    ['p1', 100],
    ['p11', 95],
  ]);
  assert.equal(readLeaderboardPeriod(legacy, period, 'lifetime', 'snake', today, zone), legacy.snake);
  assert.deepEqual(readLeaderboardPeriod(legacy, period, 'today', 'memory', today, zone), []);
  assert.deepEqual(readLeaderboardPeriod(legacy, undefined, 'today', 'snake', today, zone), []);
});

test('daily and ISO weekly rollover follows the office zone, including periods with no new submissions', () => {
  const legacy = createSeededNpcLeaderboards(false);
  // Sunday 23:59:59 ICT is still Sunday UTC. Monday in the office changes both keys.
  const sunday = Date.UTC(2026, 11, 6, 16, 59, 59);
  const monday = sunday + 1000;
  const tuesday = monday + 86400000;
  const previous = recordPeriodLeaderboardScore(undefined, 'gomoku', 'p', 'Player', 19, sunday, zone);
  assert.equal(previous.today.key, getLocalDateKey(sunday, zone));
  assert.equal(previous.week.key, getIsoWeekKey(sunday, zone));
  assert.deepEqual(readLeaderboardPeriod(legacy, previous, 'today', 'gomoku', monday, zone), []);
  assert.deepEqual(readLeaderboardPeriod(legacy, previous, 'week', 'gomoku', monday, zone), []);
  assert.equal(getLocalDateKey(monday, 'UTC'), getLocalDateKey(sunday, 'UTC'));
  assert.equal(isLeaderboardWindowObserved('today', { at: sunday, timeZone: zone }, monday, zone), false);
  assert.equal(isLeaderboardWindowObserved('week', { at: sunday, timeZone: zone }, monday, zone), false);
  assert.equal(isLeaderboardWindowObserved('week', { at: monday, timeZone: zone }, tuesday, zone), true);
  const next = recordPeriodLeaderboardScore(previous, 'gomoku', 'p', 'Player', 4, monday, zone);
  assert.equal(next.trackedFrom, sunday);
  assert.deepEqual(list(readLeaderboardPeriod(legacy, next, 'today', 'gomoku', monday, zone)), [['p', 4]]);
  assert.deepEqual(readLeaderboardPeriod(legacy, next, 'today', 'gomoku', tuesday, zone), []);
  assert.deepEqual(list(readLeaderboardPeriod(legacy, next, 'week', 'gomoku', tuesday, zone)), [['p', 4]]);
  const late = recordPeriodLeaderboardScore(next, 'gomoku', 'p', 'Player', 25, sunday, zone);
  assert.deepEqual(late, next, 'stale prior windows cannot replace the current day or week');
});

test('period buckets use deterministic ties, caps, and optional forward-compatible world JSON', () => {
  const oldWorld = createDefaultOfficeWorldState(true, old, zone);
  assert.ok(isOfficeWorld(JSON.parse(JSON.stringify(oldWorld))));
  assert.equal(oldWorld.leaderboardPeriods, undefined);
  let periods = recordPeriodLeaderboardScore(undefined, 'tetris', 'first', 'First', 100, today, zone);
  for (let i = 1; i < 15; i++) {
    periods = recordPeriodLeaderboardScore(periods, 'tetris', `p${i}`, `Player ${i}`, 100, today + i, zone);
  }
  assert.equal(periods.today.boards.tetris.length, LEADERBOARD_LIMIT);
  assert.equal(periods.today.boards.tetris[0].playerId, 'first');
  assert.deepEqual(periods.today.boards, periods.week.boards);
  assert.equal(
    periods.today.boards.tetris.some(({ isNpc }) => isNpc),
    false,
  );
  const persisted = JSON.parse(JSON.stringify({ ...oldWorld, leaderboardPeriods: periods }));
  assert.ok(isOfficeWorld(persisted));
  assert.deepEqual(persisted.leaderboards, oldWorld.leaderboards, 'lifetime including local demo NPCs is preserved');
  assert.ok(persisted.leaderboardPeriods);
  persisted.leaderboardPeriods.today.boards.tetris.push(...periods.today.boards.tetris);
  assert.equal(isOfficeWorld(persisted), false);
});

test('stored period metadata rejects non-dates, impossible ISO weeks and out-of-window score timestamps', () => {
  const world = createDefaultOfficeWorldState(false, today, zone);
  const valid = recordPeriodLeaderboardScore(undefined, 'snake', 'p', 'Player', 12, today, zone);
  const checked = (leaderboardPeriods: unknown) =>
    isOfficeWorld(JSON.parse(JSON.stringify({ ...world, leaderboardPeriods })));
  assert.ok(checked(valid));

  const timeClip = 8640000000000000;
  for (const trackedFrom of [timeClip + 1, Number.MAX_SAFE_INTEGER, -1, today + 0.5]) {
    assert.equal(checked({ ...valid, trackedFrom }), false);
  }
  for (const key of ['2026-02-29', '2026-04-31', '2026-13-01', '2026-12-00', '2026-2-01']) {
    assert.equal(checked({ ...valid, today: { ...valid.today, key } }), false, key);
  }
  const empty = createSeededNpcLeaderboards(false);
  for (const key of ['2025-W53', '2026-W00', '2026-W54', '2026-W1']) {
    assert.equal(checked({ ...valid, week: { key, boards: empty } }), false, key);
  }
  const leapDay = Date.UTC(2024, 1, 29, 3);
  assert.ok(checked(recordPeriodLeaderboardScore(undefined, 'snake', 'p', 'Player', 12, leapDay, zone)));
  const finalWeek53 = Date.UTC(2026, 11, 31, 3);
  const week53 = recordPeriodLeaderboardScore(undefined, 'snake', 'p', 'Player', 12, finalWeek53, zone);
  assert.equal(week53.week.key, '2026-W53');
  assert.ok(checked(week53));

  const entry = valid.today.boards.snake[0];
  for (const updatedAt of [old, Number.MAX_SAFE_INTEGER]) {
    assert.equal(
      checked({
        ...valid,
        today: {
          ...valid.today,
          boards: {
            ...valid.today.boards,
            snake: [{ ...entry, updatedAt }],
          },
        },
      }),
      false,
    );
  }
  assert.equal(checked({ ...valid, timeZone: 'Asia/Not_A_Zone', today: { ...valid.today, boards: empty } }), false);
  assert.ok(isOfficeWorld(world), 'legacy lifetime-only world is still accepted');
});

test('ranking view shows all game and period controls, true ready-empty and prospective coverage', () => {
  const { now, timeZone } = officeBusinessTime();
  const lifetime = createSeededNpcLeaderboards(false);
  lifetime.snake = mergeLeaderboardScore([], 'old', 'All-time snapshot player', 100, old);
  const leaderboardPeriods = recordPeriodLeaderboardScore(
    undefined,
    'snake',
    'ranked',
    'Current period player',
    12,
    Math.floor(now),
    timeZone,
  );
  const props = {
    observation: { at: now, timeZone },
    leaderboards: lifetime,
    leaderboardPeriods,
    setGame() {},
    setPeriod() {},
    async refresh() {},
  };
  const html = renderToStaticMarkup(createElement(LeaderboardPanel, { ...props, game: 'snake', period: 'today' }));
  for (const text of ['Cờ Caro 9×9', 'Snake', 'Tetris', 'Lật Thẻ', 'Tất cả thời gian', 'Hôm nay', 'Tuần này']) {
    assert.ok(html.includes(text), text);
  }
  assert.match(html, /điểm cũ vẫn ở mục Tất cả thời gian/);
  assert.match(html, /Current period player/);
  assert.doesNotMatch(html, /All-time snapshot player|Đang tải lại/);
  const empty = renderToStaticMarkup(createElement(LeaderboardPanel, { ...props, game: 'memory', period: 'week' }));
  assert.match(empty, /Không có điểm xếp hạng trong phạm vi này/);
  assert.doesNotMatch(empty, /Current period player/);
  const unread = renderToStaticMarkup(
    createElement(LeaderboardPanel, {
      ...props,
      observation: { at: now - 8 * 86400000, timeZone },
      game: 'memory',
      period: 'today',
    }),
  );
  assert.match(unread, /Chưa cập nhật dữ liệu kỳ này/);
  assert.doesNotMatch(unread, /Không có điểm xếp hạng trong phạm vi này|Đang tải lại/);
  const local = renderToStaticMarkup(
    createElement(LeaderboardPanel, {
      ...props,
      observation: undefined,
      refresh: undefined,
      game: 'memory',
      period: 'today',
    }),
  );
  assert.match(local, /Không thể tải lại thủ công trong phiên này/);
  assert.match(local, /Chưa cập nhật dữ liệu kỳ này/);
  assert.doesNotMatch(local, /Tải lại bảng xếp hạng|Hãy tải lại|Không có điểm xếp hạng trong phạm vi này|Đang tải lại/);
});

test('ranking panel tolerates unrenderable dates without reporting a confirmed empty period', () => {
  const { now, timeZone } = officeBusinessTime();
  const leaderboards = createSeededNpcLeaderboards(false);
  leaderboards.snake = mergeLeaderboardScore([], 'old', 'Lifetime source', 75, old);
  const periods = recordPeriodLeaderboardScore(undefined, 'snake', 'p', 'Player', 5, Math.floor(now), timeZone);
  const props = {
    leaderboards,
    observation: { at: now, timeZone },
    setGame() {},
    setPeriod() {},
    async refresh() {},
  };
  for (const leaderboardPeriods of [
    { ...periods, trackedFrom: Number.MAX_SAFE_INTEGER },
    { ...periods, timeZone: 'Asia/Not_A_Zone' },
  ]) {
    const current = renderToStaticMarkup(
      createElement(LeaderboardPanel, {
        ...props,
        leaderboardPeriods,
        game: 'memory',
        period: 'today',
      }),
    );
    assert.match(current, /Chưa cập nhật dữ liệu kỳ này/);
    assert.doesNotMatch(current, /Không có điểm xếp hạng trong phạm vi này|Điểm đầu tiên được ghi nhận/);
    const lifetime = renderToStaticMarkup(
      createElement(LeaderboardPanel, {
        ...props,
        leaderboardPeriods,
        game: 'snake',
        period: 'lifetime',
      }),
    );
    assert.match(lifetime, /Lifetime source/);
  }
});
