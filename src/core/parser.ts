import type { DraftTask, Priority, Recurrence } from '../types';

export interface RuleResult {
  title: string;
  dueAt: string | null;
  priority: Priority;
  recurrence: Recurrence;
  matchedTime: boolean;
  assumed: boolean;
}

const MONTHS: Record<string, number> = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4,
  may: 5, june: 6, jun: 6, july: 7, jul: 7, august: 8, aug: 8,
  september: 9, sept: 9, sep: 9, october: 10, oct: 10, november: 11, nov: 11,
  december: 12, dec: 12,
};

const WD_FULL: Record<string, number> = {
  monday: 0, tuesday: 1, wednesday: 2, thursday: 3, friday: 4, saturday: 5, sunday: 6,
};

const WD_ABBR: Record<string, number> = {
  mon: 0, tue: 1, tues: 1, wed: 2, thu: 3, thur: 3, thurs: 3, fri: 4, sat: 5, sun: 6,
};

const PART_OF_DAY: Record<string, { h: number; m: number }> = {
  morning: { h: 9, m: 0 },
  afternoon: { h: 15, m: 0 },
  evening: { h: 18, m: 0 },
  tonight: { h: 20, m: 0 },
  night: { h: 21, m: 0 },
};

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, 'half an': 0.5, 'half a': 0.5,
};

const MONTH_RE = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
const WD_FULL_RE = Object.keys(WD_FULL).join('|');
const WD_ABBR_RE = Object.keys(WD_ABBR).sort((a, b) => b.length - a.length).join('|');

const F = 'i';

function re(pattern: string, flags = F): RegExp {
  return new RegExp(pattern, flags);
}

const RE_REL = re(
  `\\bin\\s+(?<n>\\d+(?:\\.\\d+)?|half an?|an?|one|two|three|four|five)\\s*` +
  `(?<u>minutes?|mins?|hours?|hrs?|days?|weeks?)\\b`,
);
const RE_EVERY_WD = re(`\\bevery\\s+(?<wd>${WD_FULL_RE})\\b`);
const RE_EVERY = re(`\\bevery\\s+(?:other\\s+)?(?<u>day|week|month|morning|evening|night)\\b`);
const RE_FREQ = re(`\\b(?<f>daily|weekly|monthly)\\b`);
const RE_ISO_DATE = re(`\\b(?<y>\\d{4})-(?<m>\\d{2})-(?<d>\\d{2})\\b`, '');
const RE_DAY_MONTH = re(
  `\\b(?:on\\s+)?(?<d>\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?(?<m>${MONTH_RE})\\b(?:\\s*,?\\s*(?<y>\\d{4}))?`,
);
const RE_MONTH_DAY = re(
  `\\b(?:on\\s+)?(?<m>${MONTH_RE})\\.?\\s+(?<d>\\d{1,2})(?:st|nd|rd|th)?\\b(?:\\s*,?\\s*(?<y>\\d{4}))?`,
);
const RE_NUM_DATE = re(`\\b(?:on\\s+)?(?<d>\\d{1,2})[/-](?<m>\\d{1,2})(?:[/-](?<y>\\d{2,4}))?\\b`, '');
const RE_WD_FULL = re(`\\b(?:(?<mod>next|this|coming)\\s+)?(?:on\\s+)?(?<wd>${WD_FULL_RE})\\b`);
const RE_WD_ABBR = re(`\\b(?:(?<mod>next|this)\\s+|on\\s+|by\\s+)(?<wd>${WD_ABBR_RE})\\b`);
const RE_DAY_AFTER = re(`\\bday after tomorrow\\b`);
const RE_TOMORROW = re(`\\b(?:tomorrow|tmrw|tmr)\\b`);
const RE_TODAY = re(`\\btoday\\b`);
const RE_TONIGHT = re(`\\btonight\\b`);
const RE_NEXT_WEEK = re(`\\bnext week\\b`);
const RE_PART = re(`\\b(?:this\\s+|in the\\s+)?(?<p>morning|afternoon|evening|night)\\b`);
const RE_TIME_AMPM = re(
  `(?:\\b(?:at|@|by|before|around)\\s*)?\\b(?<h>\\d{1,2})(?::(?<mi>\\d{2}))?\\s*(?<ap>[ap])\\.?m\\.?(?![a-z])`,
);
const RE_TIME_24 = re(
  `(?:\\b(?:at|@|by|before|around)\\s*)?\\b(?<h>[01]?\\d|2[0-3]):(?<mi>[0-5]\\d)\\b(?!\\s*[ap]\\.?m)`,
);
const RE_NOON = re(`\\b(?:at\\s+)?(?<w>noon|midday|midnight)\\b`);
const RE_TIME_BARE = re(`\\b(?:at|@)\\s*(?<h>\\d{1,2})\\b(?!\\s*[:/\\-]|\\s*[ap]\\.?m)`);
const RE_URGENT = re(`\\b(?:urgent(?:ly)?|asap|critical|immediately)\\b[:!,]?`);
const RE_HIGH = re(`\\b(?:important|high priority|priority)\\b[:!,]?`);
const RE_LOW = re(`\\b(?:low priority|whenever|someday)\\b`);
const RE_PREFIX = re(
  `^\\s*(?:please\\s+)?(?:remind\\s+me|reminder|remember|don'?t\\s+forget|to-?do|task|note(?:\\s+to\\s+self)?` +
  `|set\\s+(?:an?\\s+)?alarm(?:\\s+for)?|alarm|wake\\s+me(?:\\s+up)?)` +
  `\\s*(?:to|about|that|for|:|-)?\\s*`,
);
const RE_EDGE_WORDS = re(`(?:^|\\s)(?:on|at|by|before|for|due|from|till|until|in|the|next|this|every|and)\\s*$`);
const RE_LEAD_WORDS = re(`^\\s*(?:on|at|by|before|due|and)\\s+`);

class Work {
  readonly original: string;
  work: string;
  spans: Array<[number, number]> = [];

  constructor(text: string) {
    this.original = text;
    this.work = text;
  }

  take(m: RegExpExecArray): void {
    const s = m.index;
    const e = s + m[0].length;
    this.spans.push([s, e]);
    this.work = this.work.slice(0, s) + ' '.repeat(e - s) + this.work.slice(e);
  }

  search(pattern: RegExp, validator?: (m: RegExpExecArray) => boolean): RegExpExecArray | null {
    let pos = 0;
    const flags = pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g';
    const global = new RegExp(pattern.source, flags);
    while (true) {
      global.lastIndex = pos;
      const m = global.exec(this.work);
      if (!m) return null;
      if (!validator || validator(m)) {
        this.take(m);
        return m;
      }
      pos = m.index + Math.max(1, m[0].length);
    }
  }

  remainder(): string {
    const chars = this.original.split('');
    for (const [s, e] of this.spans) {
      for (let i = s; i < e && i < chars.length; i += 1) chars[i] = ' ';
    }
    return chars.join('');
  }
}

function safeDate(y: number, m: number, d: number): Date | null {
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function pyWeekday(date: Date): number {
  // Mon=0 .. Sun=6
  return (date.getDay() + 6) % 7;
}

function nextWeekdayPy(today: Date, wd: number, modifier: string | null | undefined, allowToday = false): Date {
  if (modifier && modifier.toLowerCase() === 'next') {
    const mondayNext = addDays(startOfDay(today), 7 - pyWeekday(today));
    return addDays(mondayNext, wd);
  }
  let ahead = (wd - pyWeekday(today)) % 7;
  if (ahead < 0) ahead += 7;
  if (ahead === 0 && !allowToday) ahead = 7;
  return addDays(startOfDay(today), ahead);
}

function combineLocal(date: Date, h: number, m: number): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, m, 0, 0);
  return d;
}

function cleanTitle(text: string): string {
  let t = text.replace(RE_PREFIX, '');
  t = t.replace(/\s+/g, ' ').trim().replace(/^[ \t,.;:\-–—!]+|[ \t,.;:\-–—!]+$/g, '');
  for (let i = 0; i < 4; i += 1) {
    let next = t.replace(RE_EDGE_WORDS, '').replace(/^[ \t,.;:\-–—]+|[ \t,.;:\-–—]+$/g, '');
    next = next.replace(RE_LEAD_WORDS, '').replace(/^[ \t,.;:\-–—]+|[ \t,.;:\-–—]+$/g, '');
    if (next === t) break;
    t = next;
  }
  t = t.replace(/\s+/g, ' ').trim();
  if (t && t[0] === t[0].toLowerCase() && t[0] !== t[0].toUpperCase()) {
    t = t[0].toUpperCase() + t.slice(1);
  }
  return t;
}

function toIsoOrNull(date: Date | null): string | null {
  if (!date || Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function parseLine(text: string, now: Date = new Date()): RuleResult {
  const nowLocal = new Date(now);
  const today = startOfDay(nowLocal);
  const w = new Work(text);

  let exact: Date | null = null;
  let theDate: Date | null = null;
  let theTime: { h: number; m: number } | null = null;
  let partTime: { h: number; m: number } | null = null;
  let recurrence: Recurrence = 'none';
  let recurWeekday: number | null = null;
  let matched = false;
  let assumed = false;

  // --- relative offsets: "in 2 hours"
  let m = w.search(RE_REL);
  if (m) {
    const raw = (m.groups?.n ?? '').toLowerCase();
    let n = NUMBER_WORDS[raw];
    if (n === undefined) n = parseFloat(raw);
    const unit = (m.groups?.u ?? '').toLowerCase();
    matched = true;
    if (unit.startsWith('min')) {
      exact = new Date(nowLocal.getTime() + n * 60_000);
    } else if (unit.startsWith('hour') || unit.startsWith('hr')) {
      exact = new Date(nowLocal.getTime() + n * 3_600_000);
    } else if (unit.startsWith('day')) {
      theDate = addDays(today, Math.trunc(n));
    } else {
      theDate = addDays(today, Math.trunc(n) * 7);
    }
    if (exact) {
      exact.setSeconds(0, 0);
    }
  }

  // --- recurrence
  m = w.search(RE_EVERY_WD);
  if (m) {
    recurrence = 'weekly';
    recurWeekday = WD_FULL[(m.groups?.wd ?? '').toLowerCase()];
    matched = true;
  } else {
    m = w.search(RE_EVERY);
    if (m) {
      const unit = (m.groups?.u ?? '').toLowerCase();
      matched = true;
      if (unit === 'day' || unit === 'morning' || unit === 'evening' || unit === 'night') {
        recurrence = 'daily';
        if (unit !== 'day') partTime = PART_OF_DAY[unit];
      } else if (unit === 'week') {
        recurrence = 'weekly';
      } else {
        recurrence = 'monthly';
      }
    } else {
      m = w.search(RE_FREQ);
      if (m) {
        recurrence = (m.groups?.f ?? 'none').toLowerCase() as Recurrence;
        matched = true;
      }
    }
  }

  // --- explicit dates
  m = w.search(RE_ISO_DATE, (x) => safeDate(Number(x.groups?.y), Number(x.groups?.m), Number(x.groups?.d)) !== null);
  if (m) {
    theDate = safeDate(Number(m.groups?.y), Number(m.groups?.m), Number(m.groups?.d));
    matched = true;
  }
  if (theDate === null) {
    for (const pat of [RE_DAY_MONTH, RE_MONTH_DAY]) {
      m = w.search(pat, (x) => {
        const mo = MONTHS[(x.groups?.m ?? '').toLowerCase()];
        const d = Number(x.groups?.d);
        const y = x.groups?.y ? Number(x.groups?.y) : 2000;
        return safeDate(y, mo, d) !== null || (d === 29 && mo === 2);
      });
      if (m) {
        const mo = MONTHS[(m.groups?.m ?? '').toLowerCase()];
        const d = Number(m.groups?.d);
        if (m.groups?.y) {
          theDate = safeDate(Number(m.groups.y), mo, d);
        } else {
          theDate = safeDate(today.getFullYear(), mo, d);
          if (theDate === null || startOfDay(theDate).getTime() < today.getTime()) {
            theDate = safeDate(today.getFullYear() + 1, mo, d);
          }
        }
        matched = theDate !== null;
        break;
      }
    }
  }
  if (theDate === null) {
    const numOk = (x: RegExpExecArray): boolean => {
      const d = Number(x.groups?.d);
      const mo = Number(x.groups?.m);
      return d >= 1 && d <= 31 && mo >= 1 && mo <= 12;
    };
    m = w.search(RE_NUM_DATE, numOk);
    if (m) {
      const d = Number(m.groups?.d);
      const mo = Number(m.groups?.m);
      if (m.groups?.y) {
        let y = Number(m.groups.y);
        if (y < 100) y += 2000;
        theDate = safeDate(y, mo, d);
      } else {
        theDate = safeDate(today.getFullYear(), mo, d);
        if (theDate !== null && startOfDay(theDate).getTime() < today.getTime()) {
          theDate = safeDate(today.getFullYear() + 1, mo, d);
        }
      }
      matched = matched || theDate !== null;
    }
  }

  // --- weekdays
  if (theDate === null) {
    m = w.search(RE_WD_FULL) || w.search(RE_WD_ABBR);
    if (m) {
      const wdStr = (m.groups?.wd ?? '').toLowerCase();
      const wd = WD_FULL[wdStr] ?? WD_ABBR[wdStr];
      theDate = nextWeekdayPy(today, wd, m.groups?.mod ?? null);
      matched = true;
    }
  }

  // --- keywords
  if (theDate === null) {
    if (w.search(RE_DAY_AFTER)) {
      theDate = addDays(today, 2);
      matched = true;
    } else if (w.search(RE_TOMORROW)) {
      theDate = addDays(today, 1);
      matched = true;
    } else if (w.search(RE_TONIGHT)) {
      theDate = today;
      partTime = PART_OF_DAY.tonight;
      matched = true;
    } else if (w.search(RE_TODAY)) {
      theDate = today;
      matched = true;
    } else if (w.search(RE_NEXT_WEEK)) {
      theDate = addDays(today, 7 - pyWeekday(today));
      matched = true;
    }
  }
  m = w.search(RE_PART);
  if (m) {
    partTime = partTime || PART_OF_DAY[(m.groups?.p ?? '').toLowerCase()];
    matched = true;
  }

  // --- clock times
  m = w.search(RE_TIME_AMPM, (x) => {
    const h = Number(x.groups?.h);
    return h >= 1 && h <= 12;
  });
  if (m) {
    let h = Number(m.groups?.h) % 12;
    if ((m.groups?.ap ?? '').toLowerCase() === 'p') h += 12;
    theTime = { h, m: Number(m.groups?.mi ?? 0) };
    matched = true;
  }
  if (theTime === null) {
    m = w.search(RE_TIME_24);
    if (m) {
      theTime = { h: Number(m.groups?.h), m: Number(m.groups?.mi) };
      matched = true;
    }
  }
  if (theTime === null) {
    m = w.search(RE_NOON);
    if (m) {
      const wword = (m.groups?.w ?? '').toLowerCase();
      if (wword === 'noon' || wword === 'midday') theTime = { h: 12, m: 0 };
      else theTime = { h: 0, m: 0 };
      matched = true;
    }
  }
  if (theTime === null) {
    m = w.search(RE_TIME_BARE, (x) => {
      const h = Number(x.groups?.h);
      return h >= 1 && h <= 12;
    });
    if (m) {
      let h = Number(m.groups?.h);
      h = h === 12 ? 12 : h <= 6 ? h + 12 : h; // 1-6 -> pm, 7-11 -> am
      theTime = { h, m: 0 };
      matched = true;
      assumed = true;
    }
  }

  // --- priority
  let priority: Priority = 'normal';
  if (w.search(RE_URGENT)) {
    priority = 'urgent';
    while (w.search(RE_URGENT)) { /* consume */ }
  } else if (w.search(RE_LOW)) {
    priority = 'low';
    while (w.search(RE_LOW)) { /* consume */ }
  } else if (w.search(RE_HIGH)) {
    priority = 'high';
    while (w.search(RE_HIGH)) { /* consume */ }
  }

  // --- resolve to a datetime
  let due: Date | null = null;
  if (exact !== null) {
    due = exact;
  } else {
    const baseTime = theTime ?? partTime;
    if (theDate === null && recurWeekday !== null) {
      theDate = nextWeekdayPy(today, recurWeekday, null, true);
      if (baseTime !== null && sameDay(theDate, today) && combineLocal(today, baseTime.h, baseTime.m).getTime() <= nowLocal.getTime()) {
        theDate = addDays(today, 7);
      }
      matched = true;
    } else if (theDate === null && (baseTime !== null || recurrence !== 'none')) {
      const candidate = combineLocal(today, (baseTime ?? { h: 9, m: 0 }).h, (baseTime ?? { h: 9, m: 0 }).m);
      theDate = candidate.getTime() > nowLocal.getTime() + 60_000 ? today : addDays(today, 1);
    }
    if (theDate !== null) {
      const bt = baseTime ?? { h: 9, m: 0 };
      due = combineLocal(theDate, bt.h, bt.m);
    }
  }

  let title = cleanTitle(w.remainder());
  if (!title) {
    title = cleanTitle(text) || text.trim().slice(0, 80) || 'Reminder';
  }

  return {
    title,
    dueAt: toIsoOrNull(due),
    priority,
    recurrence,
    matchedTime: matched,
    assumed,
  };
}

const BULLET = /^\s*(?:[-*•▪◦]|\d+[.)])\s+/;
const SPLIT = /[\n;]+|(?<=[.!?])\s+(?=[A-Z])/;

export function splitItems(text: string): string[] {
  const parts = text.split(SPLIT).map((p) => p.trim());
  const items: string[] = [];
  for (let p of parts) {
    p = p.replace(BULLET, '').trim();
    if (p.length >= 3) items.push(p);
  }
  return items.slice(0, 25);
}

export function parseText(text: string, now: Date = new Date()): DraftTask[] {
  return splitItems(text).map((line) => {
    const r = parseLine(line, now);
    return {
      title: r.title,
      notes: '',
      kind: 'task',
      priority: r.priority,
      dueAt: r.dueAt,
      recurrence: r.recurrence,
      tags: [],
      warnings: [],
    };
  });
}
