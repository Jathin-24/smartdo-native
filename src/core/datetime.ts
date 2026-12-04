import type { Recurrence } from '../types';

const MINUTE = 60_000;
const DAY = 86_400_000;

export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function dayDiff(iso: string | Date, now: Date = new Date()): number {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return Math.round((startOfDay(d).getTime() - startOfDay(now).getTime()) / DAY);
}

/** Local calendar day key, e.g. "2026-12-03". */
export function localDayKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Parse a "YYYY-MM-DD" key back into local midnight. */
export function localDayFromKey(key: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key.trim());
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function isOverdue(iso: string | null, now: Date = new Date()): boolean {
  return !!iso && new Date(iso).getTime() < now.getTime();
}

export function isToday(iso: string | Date | null, now: Date = new Date()): boolean {
  if (!iso) return false;
  return isSameDay(typeof iso === 'string' ? new Date(iso) : iso, now);
}

export function isUpcoming(iso: string | null, now: Date = new Date()): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  return d.getTime() > now.getTime() && !isToday(d, now);
}

export function formatTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function formatDue(iso: string | null, now: Date = new Date()): string {
  if (!iso) return 'No date';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'No date';
  const diff = dayDiff(d, now);
  const time = formatTime(d);
  if (diff === 0) return `Today ${time}`;
  if (diff === 1) return `Tomorrow ${time}`;
  if (diff === -1) return `Yesterday ${time}`;
  if (diff > 1 && diff < 7) {
    return `${d.toLocaleDateString([], { weekday: 'short' })} ${time}`;
  }
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${time}`;
}

export function formatDayHeader(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const diff = dayDiff(d, now);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' });
}

/** Value used by the edit form: local "YYYY-MM-DD HH:mm". */
export function toDateTimeInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(
    d.getHours(),
  )}:${pad2(d.getMinutes())}`;
}

/** Parse the edit form value. Accepts "YYYY-MM-DD HH:mm" and full ISO strings. */
export function fromDateTimeInput(value: string): string | null {
  const raw = value.trim();
  if (!raw) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(raw);
  if (match) {
    const [, y, m, d, h, mi] = match;
    const date = new Date(Number(y), Number(m) - 1, Number(d), Number(h), Number(mi), 0, 0);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/** Local date at a given wall-clock time. */
export function atTime(date: Date, hours: number, minutes = 0): Date {
  const d = new Date(date);
  d.setHours(hours, minutes, 0, 0);
  return d;
}

export function nextOccurrence(
  dueIso: string,
  recurrence: Recurrence,
  now: Date = new Date(),
): Date | null {
  if (recurrence === 'none') return null;
  const due = new Date(dueIso);
  if (Number.isNaN(due.getTime())) return null;

  const next = new Date(due);
  if (recurrence === 'daily') {
    next.setDate(next.getDate() + 1);
  } else if (recurrence === 'weekly') {
    next.setDate(next.getDate() + 7);
  } else if (recurrence === 'monthly') {
    const day = next.getDate();
    next.setMonth(next.getMonth() + 1);
    // Keep the same calendar day when the next month is shorter.
    if (next.getDate() !== day) next.setDate(0);
  }

  // Never create a recurrence in the past.
  while (next.getTime() <= now.getTime()) {
    if (recurrence === 'daily') next.setDate(next.getDate() + 1);
    else if (recurrence === 'weekly') next.setDate(next.getDate() + 7);
    else {
      const day = next.getDate();
      next.setMonth(next.getMonth() + 1);
      if (next.getDate() !== day) next.setDate(0);
    }
  }
  return next;
}

export function snoozeIso(minutes: number, now: Date = new Date()): string {
  return new Date(now.getTime() + minutes * MINUTE).toISOString();
}

export function minutesFromNow(iso: string, now: Date = new Date()): number {
  return Math.round((new Date(iso).getTime() - now.getTime()) / MINUTE);
}
