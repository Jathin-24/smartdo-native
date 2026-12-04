import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Task } from '../src/types';
// @ts-ignore TS5097: Node's type stripping requires the explicit .ts extension.
import {
  computeStats,
  computeStreak,
  dueDayKey,
  filterTasks,
  groupByDay,
  nextRecurringTask,
  reminderPlan,
  sortTasks,
} from '../src/core/taskLogic.ts';

/** Fixed local "now" used by every time-sensitive assertion. */
const NOW = new Date(2026, 11, 3, 10, 0, 0);

function localIso(
  year: number,
  month: number,
  day: number,
  hour = 10,
  minute = 0,
): string {
  return new Date(year, month - 1, day, hour, minute, 0, 0).toISOString();
}

let sequence = 0;

function makeTask(overrides: Partial<Task> = {}): Task {
  sequence += 1;
  return {
    id: sequence,
    title: `Task ${sequence}`,
    notes: '',
    kind: 'task',
    priority: 'normal',
    dueAt: null,
    recurrence: 'none',
    tags: [],
    status: 'pending',
    createdAt: localIso(2026, 12, 1, 9),
    updatedAt: localIso(2026, 12, 1, 9),
    completedAt: null,
    source: 'test',
    notificationIds: [],
    ...overrides,
  };
}

test('sortTasks: pending first, due ascending with null last, createdAt descending', () => {
  const earlyPending = makeTask({
    dueAt: localIso(2026, 12, 3, 12),
    createdAt: localIso(2026, 12, 2, 9),
  });
  const latePending = makeTask({
    dueAt: localIso(2026, 12, 3, 15),
    createdAt: localIso(2026, 12, 1, 9),
  });
  const newerSameDue = makeTask({
    dueAt: localIso(2026, 12, 3, 15),
    createdAt: localIso(2026, 12, 2, 9),
  });
  const noDue = makeTask();
  const doneEarly = makeTask({
    status: 'done',
    dueAt: localIso(2026, 12, 2, 9),
  });

  const input = [latePending, doneEarly, noDue, earlyPending, newerSameDue];
  const sorted = sortTasks(input);

  assert.deepEqual(
    sorted.map((task) => task.id),
    [earlyPending.id, newerSameDue.id, latePending.id, noDue.id, doneEarly.id],
  );
  // The helper must not mutate the caller's array.
  assert.equal(input[0], latePending);
});

test('filterTasks today: includes overdue earlier today and later today', () => {
  const earlier = makeTask({ dueAt: localIso(2026, 12, 3, 8) });
  const later = makeTask({ dueAt: localIso(2026, 12, 3, 15) });
  const tomorrow = makeTask({ dueAt: localIso(2026, 12, 4, 9) });
  const yesterday = makeTask({ dueAt: localIso(2026, 12, 2, 9) });
  const noDue = makeTask();
  const doneToday = makeTask({
    status: 'done',
    dueAt: localIso(2026, 12, 3, 11),
  });

  const ids = filterTasks(
    [later, tomorrow, earlier, yesterday, noDue, doneToday],
    'today',
    '',
    NOW,
  ).map((task) => task.id);

  assert.deepEqual(ids, [earlier.id, later.id]);
});

test('filterTasks upcoming: only pending tasks due after today', () => {
  const tomorrow = makeTask({ dueAt: localIso(2026, 12, 4, 9) });
  const dayAfter = makeTask({ dueAt: localIso(2026, 12, 5, 9) });
  const todayLater = makeTask({ dueAt: localIso(2026, 12, 3, 15) });
  const noteTomorrow = makeTask({
    kind: 'note',
    dueAt: localIso(2026, 12, 4, 12),
  });
  const doneTomorrow = makeTask({
    status: 'done',
    dueAt: localIso(2026, 12, 4, 10),
  });

  const ids = filterTasks(
    [dayAfter, todayLater, noteTomorrow, tomorrow, doneTomorrow],
    'upcoming',
    '',
    NOW,
  ).map((task) => task.id);

  assert.deepEqual(ids, [tomorrow.id, dayAfter.id]);
});

test('filterTasks overdue: pending tasks with due < now (overlaps today)', () => {
  const yesterday = makeTask({ dueAt: localIso(2026, 12, 2, 9) });
  const earlierToday = makeTask({ dueAt: localIso(2026, 12, 3, 8) });
  const laterToday = makeTask({ dueAt: localIso(2026, 12, 3, 15) });
  const doneYesterday = makeTask({
    status: 'done',
    dueAt: localIso(2026, 12, 2, 10),
  });

  const tasks = [laterToday, doneYesterday, earlierToday, yesterday];
  const ids = filterTasks(tasks, 'overdue', '', NOW).map((task) => task.id);

  assert.deepEqual(ids, [yesterday.id, earlierToday.id]);
  // Documented overlap: the overdue task from earlier today is also "today".
  assert.deepEqual(
    filterTasks(tasks, 'today', '', NOW).map((task) => task.id),
    [earlierToday.id, laterToday.id],
  );
});

test('filterTasks nodate: only pending tasks without a due date', () => {
  const noDue = makeTask();
  const doneNoDue = makeTask({ status: 'done' });
  const noteNoDue = makeTask({ kind: 'note' });
  const withDue = makeTask({ dueAt: localIso(2026, 12, 5, 9) });

  const ids = filterTasks(
    [doneNoDue, noDue, noteNoDue, withDue],
    'nodate',
    '',
    NOW,
  ).map((task) => task.id);

  assert.deepEqual(ids, [noDue.id]);
});

test('filterTasks notes: only pending notes', () => {
  const pendingNote = makeTask({ kind: 'note', title: 'Ideas' });
  const doneNote = makeTask({ kind: 'note', status: 'done' });
  const pendingTask = makeTask();

  const ids = filterTasks(
    [doneNote, pendingTask, pendingNote],
    'notes',
    '',
    NOW,
  ).map((task) => task.id);

  assert.deepEqual(ids, [pendingNote.id]);
});

test('filterTasks done: every completed item, newest first', () => {
  const doneNote = makeTask({
    kind: 'note',
    status: 'done',
    createdAt: localIso(2026, 12, 3, 8),
  });
  const doneNew = makeTask({
    status: 'done',
    createdAt: localIso(2026, 12, 2, 9),
  });
  const doneOld = makeTask({
    status: 'done',
    createdAt: localIso(2026, 12, 1, 9),
  });
  const pending = makeTask();

  const ids = filterTasks(
    [doneOld, pending, doneNew, doneNote],
    'done',
    '',
    NOW,
  ).map((task) => task.id);

  assert.deepEqual(ids, [doneNote.id, doneNew.id, doneOld.id]);
});

test('filterTasks query matches title, notes and tags case-insensitively', () => {
  const milk = makeTask({
    title: 'Buy MILK',
    createdAt: localIso(2026, 12, 1, 9),
  });
  const store = makeTask({
    title: 'Other errand',
    notes: 'From the corner store',
    createdAt: localIso(2026, 12, 2, 9),
  });
  const home = makeTask({
    title: 'Clean',
    tags: ['Home', 'Errands'],
    createdAt: localIso(2026, 12, 3, 9),
  });
  const other = makeTask({
    title: 'Read a book',
    createdAt: localIso(2026, 12, 4, 9),
  });
  const doneMilk = makeTask({
    title: 'Buy milk (done)',
    status: 'done',
  });
  const tasks = [milk, store, home, other, doneMilk];

  assert.deepEqual(
    filterTasks(tasks, 'nodate', 'MILK', NOW).map((task) => task.id),
    [milk.id],
  );
  assert.deepEqual(
    filterTasks(tasks, 'nodate', '  corner ', NOW).map((task) => task.id),
    [store.id],
  );
  assert.deepEqual(
    filterTasks(tasks, 'nodate', 'home', NOW).map((task) => task.id),
    [home.id],
  );
  assert.deepEqual(
    filterTasks(tasks, 'nodate', 'missing', NOW).map((task) => task.id),
    [],
  );
  // No query: all pending no-date tasks, newest first.
  assert.deepEqual(
    filterTasks(tasks, 'nodate', '', NOW).map((task) => task.id),
    [other.id, home.id, store.id, milk.id],
  );
});

test('computeStats counts today, overdue, open and recent completions', () => {
  const todayMorning = makeTask({ dueAt: localIso(2026, 12, 3, 8) });
  const todayAfternoon = makeTask({ dueAt: localIso(2026, 12, 3, 15) });
  const yesterday = makeTask({ dueAt: localIso(2026, 12, 2, 9) });
  const tomorrow = makeTask({ dueAt: localIso(2026, 12, 4, 9) });
  const noDue = makeTask();
  const note = makeTask({ kind: 'note' });
  const doneRecent = makeTask({
    status: 'done',
    completedAt: localIso(2026, 12, 1, 10),
  });
  const doneOld = makeTask({
    status: 'done',
    completedAt: localIso(2026, 11, 20, 10),
  });
  const doneFuture = makeTask({
    status: 'done',
    completedAt: localIso(2026, 12, 4, 10),
  });

  const stats = computeStats(
    [
      todayAfternoon,
      doneOld,
      yesterday,
      note,
      doneRecent,
      tomorrow,
      todayMorning,
      noDue,
      doneFuture,
    ],
    NOW,
  );

  assert.deepEqual(stats, {
    today: 2,
    overdue: 2,
    open: 6,
    doneLast7Days: 1,
    streak: 0,
    bestStreak: 1,
  });
});

test('nextRecurringTask daily: copies fields and advances one day', () => {
  const task = makeTask({
    title: 'Standup',
    notes: 'Team sync',
    kind: 'task',
    priority: 'high',
    tags: ['work', 'daily'],
    recurrence: 'daily',
    dueAt: localIso(2026, 12, 3, 9),
  });

  const next = nextRecurringTask(task, NOW);
  assert.ok(next);
  assert.equal(next.title, 'Standup');
  assert.equal(next.notes, 'Team sync');
  assert.equal(next.kind, 'task');
  assert.equal(next.priority, 'high');
  assert.deepEqual(next.tags, ['work', 'daily']);
  assert.equal(next.recurrence, 'daily');
  assert.equal(next.source, 'recurrence');
  assert.equal(next.dueAt, localIso(2026, 12, 4, 9));
  assert.equal('status' in next, false);
  assert.equal('completedAt' in next, false);
});

test('nextRecurringTask weekly: advances seven days from the due date', () => {
  const task = makeTask({
    recurrence: 'weekly',
    dueAt: localIso(2026, 12, 1, 9),
  });

  const next = nextRecurringTask(task, NOW);
  assert.ok(next);
  assert.equal(next.dueAt, localIso(2026, 12, 8, 9));
});

test('nextRecurringTask monthly: advances to the same day next month', () => {
  const task = makeTask({
    recurrence: 'monthly',
    dueAt: localIso(2026, 11, 30, 9),
  });

  const next = nextRecurringTask(task, NOW);
  assert.ok(next);
  assert.equal(next.dueAt, localIso(2026, 12, 30, 9));
});

test('nextRecurringTask returns null for one-off or undated tasks', () => {
  assert.equal(
    nextRecurringTask(
      makeTask({ recurrence: 'none', dueAt: localIso(2026, 12, 5, 9) }),
      NOW,
    ),
    null,
  );
  assert.equal(
    nextRecurringTask(makeTask({ recurrence: 'daily', dueAt: null }), NOW),
    null,
  );
});

test('dueDayKey returns the local calendar day', () => {
  assert.equal(dueDayKey(localIso(2026, 12, 3, 10)), '2026-12-03');
  assert.equal(dueDayKey(localIso(2026, 1, 5, 0, 5)), '2026-01-05');
  assert.equal(dueDayKey('not-a-date'), '');
});

test('groupByDay groups by local day and orders groups chronologically', () => {
  const yesterday = makeTask({ dueAt: localIso(2026, 12, 2, 9) });
  const todayLate = makeTask({ dueAt: localIso(2026, 12, 3, 15) });
  const todayEarly = makeTask({ dueAt: localIso(2026, 12, 3, 8) });
  const tomorrow = makeTask({ dueAt: localIso(2026, 12, 4, 9) });
  const noDue = makeTask();

  const groups = groupByDay(
    [tomorrow, noDue, todayLate, yesterday, todayEarly],
    NOW,
  );

  assert.deepEqual(
    groups.map((group) => group.key),
    ['2026-12-02', '2026-12-03', '2026-12-04', 'nodate'],
  );
  assert.deepEqual(
    groups.map((group) => group.title),
    ['Yesterday', 'Today', 'Tomorrow', 'No date'],
  );
  assert.deepEqual(
    groups.map((group) => group.data.length),
    [1, 2, 1, 1],
  );
  assert.deepEqual(
    groups[1].data.map((task) => task.id),
    [todayEarly.id, todayLate.id],
  );
  assert.deepEqual(
    groups[3].data.map((task) => task.id),
    [noDue.id],
  );
});

test('reminderPlan schedules a lead reminder and the due notification', () => {
  const task = makeTask({ dueAt: localIso(2026, 12, 3, 11) });

  const plan = reminderPlan(task, 10, NOW);

  assert.equal(plan.length, 2);
  assert.equal(
    plan[0].fireAt.getTime(),
    new Date(2026, 11, 3, 10, 50).getTime(),
  );
  assert.equal(plan[0].body, 'Reminder • due in 10 minutes');
  assert.equal(plan[0].channel, 'reminders');
  assert.equal(plan[1].fireAt.getTime(), new Date(2026, 11, 3, 11).getTime());
  assert.equal(plan[1].body, 'Due now');
  assert.equal(plan[1].channel, 'alarms');
});

test('reminderPlan uses 10 minutes by default and handles singular minutes', () => {
  const defaultPlan = reminderPlan(
    makeTask({ dueAt: localIso(2026, 12, 3, 11) }),
    undefined,
    NOW,
  );
  assert.equal(defaultPlan.length, 2);
  assert.equal(defaultPlan[0].body, 'Reminder • due in 10 minutes');

  const oneMinute = reminderPlan(
    makeTask({ dueAt: localIso(2026, 12, 3, 11) }),
    1,
    NOW,
  );
  assert.equal(oneMinute.length, 2);
  assert.equal(oneMinute[0].body, 'Reminder • due in 1 minute');
});

test('reminderPlan skips the lead reminder when it is not in the future', () => {
  const task = makeTask({ dueAt: localIso(2026, 12, 3, 11) });

  // 90 minutes before 11:00 is 09:30, already in the past.
  assert.deepEqual(
    reminderPlan(task, 90, NOW).map((item) => item.body),
    ['Due now'],
  );
  // Exactly now also does not qualify (strictly future check).
  assert.deepEqual(
    reminderPlan(task, 60, NOW).map((item) => item.body),
    ['Due now'],
  );
  assert.deepEqual(
    reminderPlan(task, 0, NOW).map((item) => item.body),
    ['Due now'],
  );
  assert.deepEqual(
    reminderPlan(task, -5, NOW).map((item) => item.body),
    ['Due now'],
  );
});

test('reminderPlan ignores notes, completed tasks, missing/invalid/past due dates', () => {
  assert.deepEqual(
    reminderPlan(
      makeTask({ kind: 'note', dueAt: localIso(2026, 12, 3, 11) }),
      10,
      NOW,
    ),
    [],
  );
  assert.deepEqual(
    reminderPlan(
      makeTask({ status: 'done', dueAt: localIso(2026, 12, 3, 11) }),
      10,
      NOW,
    ),
    [],
  );
  assert.deepEqual(reminderPlan(makeTask({ dueAt: null }), 10, NOW), []);
  assert.deepEqual(
    reminderPlan(makeTask({ dueAt: 'not-a-date' }), 10, NOW),
    [],
  );
  assert.deepEqual(
    reminderPlan(
      makeTask({ dueAt: localIso(2026, 12, 3, 9) }),
      10,
      NOW,
    ),
    [],
  );
  assert.deepEqual(
    reminderPlan(
      makeTask({ dueAt: localIso(2026, 12, 3, 10) }),
      10,
      NOW,
    ),
    [],
  );
});


test('computeStreak counts current, best and last 7 days', () => {
  const tasks = [
    makeTask({ status: 'done', completedAt: localIso(2026, 12, 3, 8) }),
    makeTask({ status: 'done', completedAt: localIso(2026, 12, 2, 8) }),
    makeTask({ status: 'done', completedAt: localIso(2026, 12, 1, 8) }),
    makeTask({ status: 'done', completedAt: localIso(2026, 11, 29, 8) }),
    makeTask({ status: 'done', completedAt: localIso(2026, 11, 20, 8) }),
  ];
  const streak = computeStreak(tasks, NOW);
  assert.equal(streak.current, 3);
  assert.equal(streak.best, 3);
  assert.equal(streak.days.length, 7);
  assert.equal(streak.days[6].count, 1);
  assert.equal(streak.days[5].count, 1);
  assert.equal(streak.days[4].count, 1);
});
