import * as SQLite from 'expo-sqlite';
import type { NewTask, Task, TaskPatch, TaskStatus } from '../types';

const DB_NAME = 'smartdo.db';
let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

interface TaskRow {
  id: number;
  title: string;
  notes: string;
  kind: string;
  priority: string;
  due_at: string | null;
  recurrence: string;
  tags: string;
  status: string;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  source: string;
  notification_ids: string;
}

function parseArray(raw: string): string[] {
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function oneOf<T extends string>(value: string, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function rowToTask(row: TaskRow): Task {
  return {
    id: row.id,
    title: row.title,
    notes: row.notes ?? '',
    kind: oneOf(row.kind, ['task', 'note'], 'task'),
    priority: oneOf(row.priority, ['low', 'normal', 'high', 'urgent'], 'normal'),
    dueAt: row.due_at || null,
    recurrence: oneOf(row.recurrence, ['none', 'daily', 'weekly', 'monthly'], 'none'),
    tags: parseArray(row.tags),
    status: oneOf(row.status, ['pending', 'done'], 'pending'),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at || null,
    source: row.source || 'manual',
    notificationIds: parseArray(row.notification_ids),
  };
}

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS tasks (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          notes TEXT NOT NULL DEFAULT '',
          kind TEXT NOT NULL DEFAULT 'task',
          priority TEXT NOT NULL DEFAULT 'normal',
          due_at TEXT,
          recurrence TEXT NOT NULL DEFAULT 'none',
          tags TEXT NOT NULL DEFAULT '[]',
          status TEXT NOT NULL DEFAULT 'pending',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          completed_at TEXT,
          source TEXT NOT NULL DEFAULT 'manual',
          notification_ids TEXT NOT NULL DEFAULT '[]'
        );
        CREATE INDEX IF NOT EXISTS idx_tasks_status_due ON tasks(status, due_at);
      `);
      return db;
    })();
  }
  return dbPromise;
}

export async function initDb(): Promise<void> {
  await getDb();
}

export async function listTasks(): Promise<Task[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<TaskRow>(
    'SELECT * FROM tasks ORDER BY created_at DESC, id DESC',
  );
  return rows.map(rowToTask);
}

export async function getTask(id: number): Promise<Task | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<TaskRow>('SELECT * FROM tasks WHERE id = ?', [id]);
  return row ? rowToTask(row) : null;
}

export async function insertTask(
  input: NewTask,
  notificationIds: string[] = [],
): Promise<Task> {
  const db = await getDb();
  const now = new Date().toISOString();
  const title = input.title.trim();
  if (!title) throw new Error('Title is required');
  const result = await db.runAsync(
    `INSERT INTO tasks
      (title, notes, kind, priority, due_at, recurrence, tags, status, created_at, updated_at, completed_at, source, notification_ids)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, NULL, ?, ?)`,
    [
      title.slice(0, 300),
      (input.notes ?? '').slice(0, 4000),
      input.kind ?? 'task',
      input.priority ?? 'normal',
      input.dueAt ?? null,
      input.recurrence ?? 'none',
      JSON.stringify((input.tags ?? []).slice(0, 5)),
      now,
      now,
      input.source ?? 'manual',
      JSON.stringify(notificationIds),
    ],
  );
  const task = await getTask(result.lastInsertRowId);
  if (!task) throw new Error('Could not read the saved task');
  return task;
}

export async function insertTasks(inputs: NewTask[]): Promise<Task[]> {
  const created: Task[] = [];
  for (const input of inputs) {
    if (input.title.trim()) created.push(await insertTask(input));
  }
  return created;
}

export async function updateTask(id: number, patch: TaskPatch): Promise<Task | null> {
  const db = await getDb();
  const sets: string[] = [];
  const values: Array<string | number | null> = [];

  const add = (column: string, value: string | number | null) => {
    sets.push(`${column} = ?`);
    values.push(value);
  };

  if (patch.title !== undefined) add('title', patch.title.trim().slice(0, 300));
  if (patch.notes !== undefined) add('notes', patch.notes.slice(0, 4000));
  if (patch.kind !== undefined) add('kind', patch.kind);
  if (patch.priority !== undefined) add('priority', patch.priority);
  if (patch.dueAt !== undefined) add('due_at', patch.dueAt);
  if (patch.recurrence !== undefined) add('recurrence', patch.recurrence);
  if (patch.tags !== undefined) add('tags', JSON.stringify(patch.tags.slice(0, 5)));
  if (patch.status !== undefined) add('status', patch.status);
  if (patch.completedAt !== undefined) add('completed_at', patch.completedAt);

  if (!sets.length) return getTask(id);

  add('updated_at', new Date().toISOString());
  values.push(id);
  await db.runAsync(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`, values);
  return getTask(id);
}

export async function setTaskStatus(
  id: number,
  status: TaskStatus,
  completedAt: string | null,
): Promise<Task | null> {
  const db = await getDb();
  await db.runAsync(
    'UPDATE tasks SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?',
    [status, completedAt, new Date().toISOString(), id],
  );
  return getTask(id);
}

export async function setNotificationIds(id: number, ids: string[]): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE tasks SET notification_ids = ? WHERE id = ?', [
    JSON.stringify(ids),
    id,
  ]);
}

export async function deleteTask(id: number): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM tasks WHERE id = ?', [id]);
}

export async function clearAllTasks(): Promise<void> {
  const db = await getDb();
  await db.execAsync("DELETE FROM tasks; DELETE FROM sqlite_sequence WHERE name = 'tasks';");
}

export async function countTasks(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM tasks');
  return row?.count ?? 0;
}
