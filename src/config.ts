export const DEFAULT_SERVER_URL = 'http://192.168.137.1:8000';
export const DEFAULT_REMIND_BEFORE = 10;
export const REQUEST_TIMEOUT_MS = 45_000;
export const APP_VERSION = '1.1.0';

export const VIEW_LABELS = {
  today: 'Today',
  upcoming: 'Upcoming',
  overdue: 'Overdue',
  nodate: 'No date',
  notes: 'Notes',
  done: 'Done',
} as const;

export function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  } catch {
    return 'Asia/Kolkata';
  }
}
