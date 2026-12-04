import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SERVER_URL } from '../src/config.ts';
import { ApiError, mapParseResponse, normalizeBaseUrl } from '../src/api/client.ts';

test('normalizeBaseUrl handles defaults, scheme, trailing slash, and spaces', () => {
  assert.equal(normalizeBaseUrl(''), DEFAULT_SERVER_URL);
  assert.equal(normalizeBaseUrl('   '), DEFAULT_SERVER_URL);
  assert.equal(normalizeBaseUrl('192.168.1.5:8000'), 'http://192.168.1.5:8000');
  assert.equal(normalizeBaseUrl('http://x:8000/'), 'http://x:8000');
  assert.equal(normalizeBaseUrl(' https://example.com/// '), 'https://example.com');
});

test('mapParseResponse maps a full valid payload', () => {
  const result = mapParseResponse({
    items: [
      {
        title: 'Buy milk',
        notes: '2%',
        kind: 'task',
        priority: 'high',
        due_at: '2026-12-03T09:00:00+05:30',
        recurrence: 'weekly',
        tags: ['#Groceries', ' home ', 'groceries'],
        warnings: ['Check time'],
      },
    ],
    source: 'ai',
    provider: 'groq',
    model: 'llama',
    warnings: ['top'],
  });

  assert.deepEqual(result, {
    items: [
      {
        title: 'Buy milk',
        notes: '2%',
        kind: 'task',
        priority: 'high',
        dueAt: '2026-12-03T09:00:00+05:30',
        recurrence: 'weekly',
        tags: ['groceries', 'home'],
        warnings: ['Check time'],
      },
    ],
    source: 'ai',
    provider: 'groq',
    model: 'llama',
    warnings: ['top'],
  });
});

test('mapParseResponse fills missing fields and falls back invalid enums', () => {
  const result = mapParseResponse({
    items: [
      {
        title: 'Note',
        kind: 'weird',
        priority: 'critical',
        recurrence: 'yearly',
        due_at: null,
        tags: 'bad',
        warnings: [1, 'ok'],
      },
    ],
    source: 'unknown-source',
  });

  assert.equal(result.items.length, 1);
  assert.deepEqual(result.items[0], {
    title: 'Note',
    notes: '',
    kind: 'task',
    priority: 'normal',
    dueAt: null,
    recurrence: 'none',
    tags: [],
    warnings: ['ok'],
  });
  assert.equal(result.source, 'offline');
  assert.equal(result.provider, null);
  assert.equal(result.model, null);
  assert.deepEqual(result.warnings, []);
});

test('mapParseResponse supports list-wrapped tasks payload', () => {
  const result = mapParseResponse(
    {
      tasks: [{ title: 'From tasks' }],
      source: 'rules',
    },
    'offline',
  );
  assert.equal(result.source, 'rules');
  assert.equal(result.items[0]?.title, 'From tasks');
});

test('mapParseResponse throws ApiError on invalid null payload', () => {
  assert.throws(
    () => mapParseResponse(null),
    (err: unknown) => err instanceof ApiError && err.message === 'Unexpected response from server',
  );
});
