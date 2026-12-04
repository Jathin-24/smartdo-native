import test from 'node:test';
import assert from 'node:assert/strict';
import {
  directKeyNames,
  extractJsonObject,
  isSimpleCapture,
  mapDirectPayload,
  normalizeDirectTask,
} from '../src/ai/direct.ts';
import { parseAiKeyUrl } from '../src/ai/importKeys.ts';
import type { AppSettings } from '../src/types.ts';

const SETTINGS: AppSettings = {
  aiMode: 'phone',
  serverUrl: 'http://localhost:8000',
  groqApiKey: '  gsk_test  ',
  geminiApiKey: '',
  openrouterApiKey: 'sk-or-test',
  ollamaApiKey: '',
  remindBeforeMinutes: 10,
  notificationsEnabled: true,
};

test('directKeyNames reports configured free providers', () => {
  assert.deepEqual(directKeyNames(SETTINGS), ['groq', 'openrouter']);
});

test('isSimpleCapture only accepts short single-action text', () => {
  assert.equal(isSimpleCapture('Call mom tomorrow 5pm'), true);
  assert.equal(isSimpleCapture('Meeting tomorrow, pay bill by Friday'), false);
  assert.equal(isSimpleCapture('a'.repeat(141)), false);
});

test('extractJsonObject tolerates code fences and surrounding text', () => {
  const parsed = extractJsonObject('Here you go:\n```json\n{"tasks":[{"title":"Buy milk"}]}\n```');
  assert.deepEqual(parsed, { tasks: [{ title: 'Buy milk' }] });
});

test('normalizeDirectTask keeps local wall-clock time and maps fields', () => {
  const now = new Date(2026, 11, 3, 10, 0);
  const task = normalizeDirectTask(
    {
      title: 'Submit report',
      notes: 'Final version',
      kind: 'task',
      priority: 'high',
      due_at: '2026-12-04T17:30',
      recurrence: 'weekly',
      tags: ['#Work', 'work', 'reports'],
    },
    now,
  );
  assert.ok(task);
  assert.equal(task.title, 'Submit report');
  assert.equal(task.notes, 'Final version');
  assert.equal(task.priority, 'high');
  assert.equal(task.recurrence, 'weekly');
  assert.equal(task.dueAt, new Date(2026, 11, 4, 17, 30).toISOString());
  assert.deepEqual(task.tags, ['work', 'reports']);
  assert.deepEqual(task.warnings, []);
});

test('normalizeDirectTask moves a just-passed time to tomorrow', () => {
  const now = new Date(2026, 11, 3, 18, 0);
  const task = normalizeDirectTask(
    { title: 'Call', kind: 'task', due_at: '2026-12-03T09:00' },
    now,
  );
  assert.ok(task);
  assert.equal(task.dueAt, new Date(2026, 11, 4, 9, 0).toISOString());
  assert.match(task.warnings[0] ?? '', /moved to tomorrow/);
});

test('normalizeDirectTask clears dates for notes and rejects empty titles', () => {
  const note = normalizeDirectTask(
    { title: 'Wifi password', kind: 'note', due_at: '2026-12-04T17:00' },
    new Date(2026, 11, 3, 10, 0),
  );
  assert.ok(note);
  assert.equal(note.dueAt, null);
  assert.equal(note.recurrence, 'none');
  assert.equal(normalizeDirectTask({ title: '   ' }), null);
});

test('mapDirectPayload accepts items and caps the task count', () => {
  const tasks = mapDirectPayload({
    items: [{ title: 'One' }, { title: 'Two' }, { title: '' }],
  });
  assert.deepEqual(
    tasks.map((task) => task.title),
    ['One', 'Two'],
  );
});

test('parseAiKeyUrl imports provider keys and switches to phone mode', () => {
  const patch = parseAiKeyUrl(
    'smartdo://ai/import?groq=gsk%5Ftest&gemini=AQ%2Eabc&openrouter=sk-or-1&ollama=oll%2B1&mode=phone',
  );
  assert.deepEqual(patch, {
    aiMode: 'phone',
    groqApiKey: 'gsk_test',
    geminiApiKey: 'AQ.abc',
    openrouterApiKey: 'sk-or-1',
    ollamaApiKey: 'oll+1',
  });
});

test('parseAiKeyUrl ignores unrelated links and links without keys', () => {
  assert.equal(parseAiKeyUrl('https://example.com'), null);
  assert.equal(parseAiKeyUrl('smartdo://ai/import'), null);
  assert.equal(parseAiKeyUrl('smartdo://ai/import?mode=phone'), null);
});
