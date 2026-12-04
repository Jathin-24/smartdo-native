import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLine, parseText, splitItems } from '../src/core/parser.ts';

const NOW = new Date(2026, 11, 3, 10, 0, 0); // Thu Dec 3 2026 10:00 local

function iso(y: number, m: number, d: number, h: number, mi = 0): string {
  return new Date(y, m - 1, d, h, mi, 0, 0).toISOString();
}

test('tomorrow 5pm', () => {
  const r = parseLine('Buy milk tomorrow 5pm', NOW);
  assert.equal(r.title, 'Buy milk');
  assert.equal(r.dueAt, iso(2026, 12, 4, 17, 0));
  assert.equal(r.matchedTime, true);
});

test('today 6:30pm', () => {
  const r = parseLine('Meeting today 6:30pm', NOW);
  assert.equal(r.title, 'Meeting');
  assert.equal(r.dueAt, iso(2026, 12, 3, 18, 30));
});

test('tonight', () => {
  const r = parseLine('Call mom tonight', NOW);
  assert.equal(r.title, 'Call mom');
  assert.equal(r.dueAt, iso(2026, 12, 3, 20, 0));
});

test('in 2 hours', () => {
  const r = parseLine('Check oven in 2 hours', NOW);
  assert.equal(r.title, 'Check oven');
  assert.equal(r.dueAt, iso(2026, 12, 3, 12, 0));
});

test('next friday', () => {
  // NOW is Thu Dec 3 2026; next Friday in Python "next" modifier means next week's weekday
  const r = parseLine('Dentist next friday', NOW);
  assert.equal(r.title, 'Dentist');
  assert.equal(r.dueAt, iso(2026, 12, 11, 9, 0));
});

test('by friday', () => {
  // "by fri" uses WD_ABBR with mod captured as by? pattern is (next|this)\s+|on\s+|by\s+ so mod is undefined but matched; next weekday
  const r = parseLine('Send report by fri', NOW);
  assert.equal(r.title, 'Send report');
  assert.equal(r.dueAt, iso(2026, 12, 4, 9, 0));
});

test('5th Dec', () => {
  const r = parseLine('Pay rent on 5th Dec', NOW);
  assert.equal(r.title, 'Pay rent');
  assert.equal(r.dueAt, iso(2026, 12, 5, 9, 0));
});

test('Dec 5', () => {
  const r = parseLine('Party Dec 5 7pm', NOW);
  assert.equal(r.title, 'Party');
  assert.equal(r.dueAt, iso(2026, 12, 5, 19, 0));
});

test('05/12 numeric date', () => {
  const r = parseLine('Deadline 05/12', NOW);
  assert.equal(r.title, 'Deadline');
  assert.equal(r.dueAt, iso(2026, 12, 5, 9, 0));
});

test('every monday 6am', () => {
  const r = parseLine('Gym every monday 6am', NOW);
  assert.equal(r.title, 'Gym');
  assert.equal(r.recurrence, 'weekly');
  // Dec 3 2026 is Thursday; next Monday is Dec 7
  assert.equal(r.dueAt, iso(2026, 12, 7, 6, 0));
});

test('daily', () => {
  const r = parseLine('Take vitamins daily', NOW);
  assert.equal(r.title, 'Take vitamins');
  assert.equal(r.recurrence, 'daily');
  assert.ok(r.dueAt);
});

test('weekly', () => {
  const r = parseLine('Review goals weekly', NOW);
  assert.equal(r.title, 'Review goals');
  assert.equal(r.recurrence, 'weekly');
  assert.ok(r.dueAt);
});

test('monthly', () => {
  const r = parseLine('Pay bills monthly', NOW);
  assert.equal(r.title, 'Pay bills');
  assert.equal(r.recurrence, 'monthly');
  assert.ok(r.dueAt);
});

test('urgent priority', () => {
  const r = parseLine('urgent call doctor tomorrow', NOW);
  assert.equal(r.priority, 'urgent');
  assert.equal(r.title, 'Call doctor');
  assert.equal(r.dueAt, iso(2026, 12, 4, 9, 0));
});

test('low priority', () => {
  const r = parseLine('low priority clean garage whenever', NOW);
  assert.equal(r.priority, 'low');
  assert.equal(r.title, 'Clean garage');
});

test('prefix cleanup', () => {
  const r = parseLine('remind me to buy eggs tomorrow at 9am', NOW);
  assert.equal(r.title, 'Buy eggs');
  assert.equal(r.dueAt, iso(2026, 12, 4, 9, 0));
});

test('splitItems multi-line and bullets', () => {
  const items = splitItems('buy milk\n- call dad; send email\n1. pay rent');
  assert.deepEqual(items, ['buy milk', 'call dad', 'send email', 'pay rent']);
});

test('buy milk has no date', () => {
  const r = parseLine('buy milk', NOW);
  assert.equal(r.title, 'Buy milk');
  assert.equal(r.dueAt, null);
  assert.equal(r.matchedTime, false);
  assert.equal(r.recurrence, 'none');
  assert.equal(r.priority, 'normal');
});

test('parseText returns multiple drafts', () => {
  const drafts = parseText('buy milk tomorrow 5pm\nurgent call doctor', NOW);
  assert.equal(drafts.length, 2);
  assert.equal(drafts[0].title, 'Buy milk');
  assert.equal(drafts[0].dueAt, iso(2026, 12, 4, 17, 0));
  assert.equal(drafts[0].notes, '');
  assert.equal(drafts[0].kind, 'task');
  assert.deepEqual(drafts[0].tags, []);
  assert.deepEqual(drafts[0].warnings, []);
  assert.equal(drafts[1].title, 'Call doctor');
  assert.equal(drafts[1].priority, 'urgent');
});

test('in 5 minutes relative', () => {
  const r = parseLine('Stand up in 5 minutes', NOW);
  assert.equal(r.dueAt, iso(2026, 12, 3, 10, 5));
});

test('bare time at 5 assumes PM', () => {
  const r = parseLine('Dinner at 5', NOW);
  assert.equal(r.dueAt, iso(2026, 12, 3, 17, 0));
  assert.equal(r.assumed, true);
});
