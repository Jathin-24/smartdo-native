/**
 * Pure task logic: sorting, views, stats, recurrence, grouping and the
 * notification plan. This module deliberately has no React Native imports so
 * it can be unit tested with plain Node.
 */
import type { NewTask, Stats, StreakDay, StreakInfo, Task, ViewKey } from '../types';
// @ts-ignore TS5097: Node's type stripping requires an explicit .ts extension,
// while Metro/TypeScript resolve the same file through this explicit path.
import {
  addDays,
  dayDiff,
  formatDayHeader,
  isToday,
  localDayFromKey,
  localDayKey,
  nextOccurrence,
  pad2,
  startOfDay,
} from './datetime.ts';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MINUTE_MS = 60_000;
/** Mirrors DEFAULT_REMIND_BEFORE from config without coupling this pure module to Expo config. */
const DEFAULT_REMIND_BEFORE_MINUTES = 10;

export interface DayGroup {
  key: string;
  title: string;
  data: Task[];
}

export interface ReminderPlanItem {
  fireAt: Date;
  body: string;
  /** Due-time alarms use the loud alarm channel; lead reminders use normal reminders. */
  channel: 'reminders' | 'alarms';
}

function dueTimestamp(task: Task): number | null {
  if (!task.dueAt) return null;
  const time = new Date(task.dueAt).getTime();
  return Number.isNaN(time) ? null : time;
}

function isPendingTask(task: Task): boolean {
  return task.kind === 'task' && task.status === 'pending';
}

function matchesQuery(task: Task, query: string): boolean {
  if (!query) return true;
  if (task.title.toLowerCase().includes(query)) return true;
  if (task.notes.toLowerCase().includes(query)) return true;
  return task.tags.join(' ').toLowerCase().includes(query);
}

function matchesView(task: Task, view: ViewKey, now: Date): boolean {
  switch (view) {
    case 'today':
      // isToday keeps tasks that were due earlier today, matching the web app.
      return isPendingTask(task) && isToday(task.dueAt, now);

    case 'upcoming': {
      const due = dueTimestamp(task);
      return (
        isPendingTask(task) &&
        due !== null &&
        startOfDay(new Date(due)).getTime() > startOfDay(now).getTime()
      );
    }

    case 'overdue': {
      // The web app filters overdue with due_at < now, which includes tasks that
      // were due earlier today. They intentionally also remain in the today view.
      const due = dueTimestamp(task);
      return isPendingTask(task) && due !== null && due < now.getTime();
    }

    case 'nodate':
      return isPendingTask(task) && dueTimestamp(task) === null;

    case 'notes':
      return task.kind === 'note' && task.status === 'pending';

    case 'done':
      return task.status === 'done';
  }
}

function compareCreatedDesc(a: Task, b: Task): number {
  const aTime = new Date(a.createdAt).getTime();
  const bTime = new Date(b.createdAt).getTime();
  const safeA = Number.isNaN(aTime) ? 0 : aTime;
  const safeB = Number.isNaN(bTime) ? 0 : bTime;
  return safeB - safeA;
}

/** Pending before done, then due ascending (no date last), then newest first. */
export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const aRank = a.status === 'done' ? 1 : 0;
    const bRank = b.status === 'done' ? 1 : 0;
    if (aRank !== bRank) return aRank - bRank;

    const aDue = dueTimestamp(a);
    const bDue = dueTimestamp(b);
    if (aDue === null && bDue !== null) return 1;
    if (aDue !== null && bDue === null) return -1;
    if (aDue !== null && bDue !== null && aDue !== bDue) return aDue - bDue;

    return compareCreatedDesc(a, b);
  });
}

/**
 * Apply a view and an optional case-insensitive query.
 *
 * Choice for overlapping views: overdue uses `due < now` (as the web app does),
 * so a pending task due earlier today appears in both `today` and `overdue`.
 * `today` deliberately keeps those tasks instead of hiding them because they
 * still belong to the current day.
 */
export function filterTasks(
  tasks: Task[],
  view: ViewKey,
  query: string = '',
  now: Date = new Date(),
): Task[] {
  const needle = query.trim().toLowerCase();
  return sortTasks(
    tasks.filter(
      (task) => matchesView(task, view, now) && matchesQuery(task, needle),
    ),
  );
}

/**
 * Completion streak. A streak stays alive if today has no completion yet but
 * yesterday does, which is how habit apps usually behave until midnight.
 * Future completion timestamps are ignored. `days` always returns the last 7
 * local calendar days (oldest first) for the streak strip.
 */
export function computeStreak(tasks: Task[], now: Date = new Date()): StreakInfo {
  const counts = new Map<string, number>();
  const nowTime = now.getTime();

  for (const task of tasks) {
    if (task.status !== 'done' || !task.completedAt) continue;
    const completed = new Date(task.completedAt);
    const time = completed.getTime();
    if (Number.isNaN(time) || time > nowTime) continue;
    const key = localDayKey(completed);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const days: StreakDay[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = addDays(startOfDay(now), -offset);
    const key = localDayKey(date);
    days.push({
      key,
      label: date.toLocaleDateString([], { weekday: 'narrow' }),
      count: counts.get(key) ?? 0,
    });
  }

  let current = 0;
  let cursor = startOfDay(now);
  if (!counts.has(localDayKey(cursor))) cursor = addDays(cursor, -1);
  while (counts.has(localDayKey(cursor))) {
    current += 1;
    cursor = addDays(cursor, -1);
  }

  let best = 0;
  let run = 0;
  let previous: Date | null = null;
  for (const key of [...counts.keys()].sort()) {
    const date = localDayFromKey(key);
    if (!date) continue;
    run = previous && dayDiff(date, previous) === 1 ? run + 1 : 1;
    if (run > best) best = run;
    previous = date;
  }

  return { current, best: Math.max(best, current), days };
}

/**
 * Counters used by the header/cards. These follow the requested definitions:
 * open counts every pending item (including notes), while today/overdue look at
 * due dates. A done item counts when completedAt is inside the last 7 days.
 */
export function computeStats(tasks: Task[], now: Date = new Date()): Stats {
  const nowTime = now.getTime();
  const cutoff = nowTime - WEEK_MS;
  let today = 0;
  let overdue = 0;
  let open = 0;
  let doneLast7Days = 0;

  for (const task of tasks) {
    if (task.status === 'pending') {
      open += 1;
      const due = dueTimestamp(task);
      if (due !== null) {
        if (isToday(task.dueAt, now)) today += 1;
        if (due < nowTime) overdue += 1;
      }
    } else if (task.status === 'done' && task.completedAt) {
      const completed = new Date(task.completedAt).getTime();
      if (!Number.isNaN(completed) && completed >= cutoff && completed <= nowTime) {
        doneLast7Days += 1;
      }
    }
  }

  const streak = computeStreak(tasks, now);
  return {
    today,
    overdue,
    open,
    doneLast7Days,
    streak: streak.current,
    bestStreak: streak.best,
  };
}

/**
 * Build the next occurrence of a recurring task. Returns null for one-off
 * tasks, tasks without a due date, or an invalid due date.
 */
export function nextRecurringTask(
  task: Task,
  now: Date = new Date(),
): NewTask | null {
  if (task.recurrence === 'none' || !task.dueAt) return null;

  const next = nextOccurrence(task.dueAt, task.recurrence, now);
  if (!next) return null;

  return {
    title: task.title,
    notes: task.notes,
    kind: task.kind,
    priority: task.priority,
    dueAt: next.toISOString(),
    recurrence: task.recurrence,
    tags: [...task.tags],
    source: 'recurrence',
  };
}

/** Local calendar day key, e.g. "2026-12-03". Empty for an invalid date. */
export function dueDayKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Group tasks by their local due day. Tasks without a (valid) due date go into
 * a final "nodate" group. Order follows sortTasks, so groups are chronological.
 */
export function groupByDay(tasks: Task[], now: Date = new Date()): DayGroup[] {
  const groups = new Map<string, DayGroup>();

  for (const task of sortTasks(tasks)) {
    const key = (task.dueAt && dueDayKey(task.dueAt)) || 'nodate';
    let group = groups.get(key);

    if (!group) {
      group = {
        key,
        title:
          key === 'nodate'
            ? 'No date'
            : formatDayHeader(task.dueAt as string, now),
        data: [],
      };
      groups.set(key, group);
    }

    group.data.push(task);
  }

  return [...groups.values()];
}

/**
 * Pure notification plan. A pending task due in the future gets an optional
 * "remind before" notification (only when that moment is still in the future)
 * plus the notification at the due time itself.
 */
export function reminderPlan(
  task: Task,
  remindBeforeMinutes: number = DEFAULT_REMIND_BEFORE_MINUTES,
  now: Date = new Date(),
): ReminderPlanItem[] {
  if (
    task.kind !== 'task' ||
    task.status !== 'pending' ||
    !task.dueAt
  ) {
    return [];
  }

  const due = new Date(task.dueAt);
  if (Number.isNaN(due.getTime()) || due.getTime() <= now.getTime()) {
    return [];
  }

  const plan: ReminderPlanItem[] = [];
  const lead = Math.round(remindBeforeMinutes);

  if (Number.isFinite(lead) && lead > 0) {
    const fireAt = new Date(due.getTime() - lead * MINUTE_MS);
    if (fireAt.getTime() > now.getTime()) {
      plan.push({
        fireAt,
        body: `Reminder • due in ${lead} minute${lead === 1 ? '' : 's'}`,
        channel: 'reminders',
      });
    }
  }

  plan.push({ fireAt: due, body: 'Due now', channel: 'alarms' });
  return plan;
}
