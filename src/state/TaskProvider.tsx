import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { directKeyNames, parseWithDirectAi, testDirectAi } from '../ai/direct';
import { SmartDoApi } from '../api/client';
import { deviceTimezone } from '../config';
import { computeStats, nextRecurringTask } from '../core/taskLogic';
import { parseText as parseOffline } from '../core/parser';
import {
  ACTION_DONE,
  ACTION_SNOOZE,
  cancelTaskReminders,
  configureNotifications,
  getNotificationPermission,
  notificationActionId,
  notificationResponseTaskId,
  openAlarmSettings,
  openNotificationSettings,
  scheduleSnooze,
  scheduleTaskReminders,
  scheduleTestAlarm,
} from '../notifications/reminders';
import {
  clearAllTasks,
  deleteTask as deleteTaskRow,
  getTask,
  initDb,
  insertTask,
  insertTasks,
  listTasks,
  setNotificationIds,
  setTaskStatus,
  updateTask as updateTaskRow,
} from '../storage/db';
import { DEFAULT_APP_SETTINGS, loadSettings, saveSettings } from '../storage/settings';
import type {
  AppSettings,
  DraftTask,
  NewTask,
  ParseResult,
  Stats,
  Task,
  TaskPatch,
} from '../types';

interface TaskContextValue {
  tasks: Task[];
  stats: Stats;
  loading: boolean;
  error: string | null;
  settings: AppSettings;
  serverOnline: boolean | null;
  refresh: () => Promise<void>;
  parseText: (text: string) => Promise<ParseResult>;
  addDrafts: (drafts: DraftTask[]) => Promise<Task[]>;
  addQuick: (title: string, dueAt?: string | null) => Promise<Task>;
  updateTask: (id: number, patch: TaskPatch) => Promise<void>;
  completeTask: (id: number) => Promise<void>;
  reopenTask: (id: number) => Promise<void>;
  snoozeTask: (id: number, minutes?: number) => Promise<void>;
  removeTask: (id: number) => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  testServer: (config?: AppSettings) => Promise<boolean>;
  enableNotifications: () => Promise<boolean>;
  sendTestAlarm: (seconds?: number) => Promise<void>;
  openNotificationSettings: () => Promise<void>;
  openAlarmSettings: () => Promise<void>;
  handleNotificationResponse: (response: any) => Promise<number | null>;
  clearData: () => Promise<void>;
}

const TaskContext = createContext<TaskContextValue | null>(null);
const EMPTY_STATS: Stats = {
  today: 0,
  overdue: 0,
  open: 0,
  doneLast7Days: 0,
  streak: 0,
  bestStreak: 0,
};

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function taskForReminder(task: Task): Task {
  return task;
}

export function TaskProvider({ children }: { children: React.ReactNode }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [serverOnline, setServerOnline] = useState<boolean | null>(null);
  const apiRef = useRef(new SmartDoApi(DEFAULT_APP_SETTINGS.serverUrl));
  const rescheduled = useRef(false);

  useEffect(() => {
    apiRef.current = new SmartDoApi(settings.serverUrl);
  }, [settings.serverUrl]);

  const refresh = useCallback(async () => {
    try {
      const rows = await listTasks();
      setTasks(rows);
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const persistNotificationIds = useCallback(async (task: Task) => {
    try {
      const ids = await scheduleTaskReminders(task, settings.remindBeforeMinutes);
      if (ids.join('|') !== task.notificationIds.join('|')) {
        await setNotificationIds(task.id, ids);
        setTasks((prev) =>
          prev.map((item) => (item.id === task.id ? { ...item, notificationIds: ids } : item)),
        );
      }
    } catch (err) {
      // Notifications are best-effort; task edits must still succeed.
      console.warn('Could not schedule reminder', messageOf(err));
    }
  }, [settings.remindBeforeMinutes]);

  const cancelNotifications = useCallback(async (task: Task) => {
    try {
      await cancelTaskReminders(task);
    } catch (err) {
      console.warn('Could not cancel reminder', messageOf(err));
    }
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await initDb();
        const saved = await loadSettings();
        if (!alive) return;
        setSettings(saved);
        apiRef.current = new SmartDoApi(saved.serverUrl);
        if (saved.notificationsEnabled) {
          await configureNotifications();
        }
        const rows = await listTasks();
        if (!alive) return;
        setTasks(rows);
        setLoading(false);

        if (!rescheduled.current) {
          rescheduled.current = true;
          // Re-arm notifications after an app reinstall/update.
          for (const task of rows) {
            if (task.kind === 'task' && task.status === 'pending' && task.dueAt) {
              const ids = await scheduleTaskReminders(task, saved.remindBeforeMinutes).catch(
                () => [],
              );
              if (ids.length) {
                await setNotificationIds(task.id, ids).catch(() => undefined);
              }
            }
          }
          const refreshed = await listTasks();
          if (alive) setTasks(refreshed);
        }

        if (saved.aiMode === 'phone') {
          if (alive) setServerOnline(directKeyNames(saved).length > 0);
        } else {
          apiRef.current
            .ping()
            .then((ok) => {
              if (alive) setServerOnline(ok);
            })
            .catch(() => {
              if (alive) setServerOnline(false);
            });
        }
      } catch (err) {
        if (alive) {
          setError(messageOf(err));
          setLoading(false);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const parseText = useCallback(
    async (text: string): Promise<ParseResult> => {
      const clean = text.trim();
      if (!clean) {
        return {
          items: [],
          source: 'offline',
          provider: null,
          model: null,
          warnings: ['Type a task or paste a message first.'],
        };
      }

      if (settings.aiMode === 'phone') {
        if (!directKeyNames(settings).length) {
          setServerOnline(false);
          const local = parseOffline(clean);
          return {
            items: local,
            source: 'rules-fallback',
            provider: null,
            model: null,
            warnings: [
              'No free AI key is saved yet. Add one in Settings, or keep using the offline parser.',
              ...(local.length ? [] : ['No tasks recognised in that text.']),
            ],
          };
        }
        try {
          const result = await parseWithDirectAi(clean, settings);
          setServerOnline(true);
          return result;
        } catch (err) {
          setServerOnline(false);
          const local = parseOffline(clean);
          return {
            items: local,
            source: 'rules-fallback',
            provider: null,
            model: null,
            warnings: [
              `Phone AI unavailable (${messageOf(err)}). Used the offline parser.`,
              ...(local.length ? [] : ['No tasks recognised in that text.']),
            ],
          };
        }
      }

      try {
        const result = await apiRef.current.parse(clean, deviceTimezone());
        setServerOnline(true);
        return result;
      } catch (err) {
        setServerOnline(false);
        const local = parseOffline(clean);
        return {
          items: local,
          source: 'rules-fallback',
          provider: null,
          model: null,
          warnings: [
            `AI server unavailable (${messageOf(err)}). Used the offline parser.`,
            ...(local.length ? [] : ['No tasks recognised in that text.']),
          ],
        };
      }
    },
    [settings],
  );

  const addDrafts = useCallback(
    async (drafts: DraftTask[]): Promise<Task[]> => {
      const valid = drafts.filter((draft) => draft.title.trim());
      const created: Task[] = [];
      for (const draft of valid) {
        const task = await insertTask({
          title: draft.title,
          notes: draft.notes,
          kind: draft.kind,
          priority: draft.priority,
          dueAt: draft.kind === 'note' ? null : draft.dueAt,
          recurrence: draft.recurrence,
          tags: draft.tags,
          source: 'app',
        });
        created.push(task);
        if (task.kind === 'task') await persistNotificationIds(task);
      }
      await refresh();
      return created;
    },
    [persistNotificationIds, refresh],
  );

  const addQuick = useCallback(
    async (title: string, dueAt?: string | null): Promise<Task> => {
      const task = await insertTask({ title, dueAt: dueAt ?? null, source: 'manual' });
      await persistNotificationIds(task);
      await refresh();
      return task;
    },
    [persistNotificationIds, refresh],
  );

  const updateTask = useCallback(
    async (id: number, patch: TaskPatch): Promise<void> => {
      const before = tasks.find((task) => task.id === id);
      if (before) await cancelNotifications(before);
      const updated = await updateTaskRow(id, patch);
      if (updated) await persistNotificationIds(updated);
      await refresh();
    },
    [cancelNotifications, persistNotificationIds, refresh, tasks],
  );

  const completeTask = useCallback(
    async (id: number): Promise<void> => {
      const task = tasks.find((item) => item.id === id) ?? (await getTask(id));
      if (!task) return;
      await cancelNotifications(task);
      const now = new Date();
      await setTaskStatus(id, 'done', now.toISOString());

      const next = nextRecurringTask(task, now);
      if (next) {
        const created = await insertTask(next);
        await persistNotificationIds(created);
      }
      await refresh();
    },
    [cancelNotifications, persistNotificationIds, refresh, tasks],
  );

  const reopenTask = useCallback(
    async (id: number): Promise<void> => {
      const task = await setTaskStatus(id, 'pending', null);
      if (task) await persistNotificationIds(task);
      await refresh();
    },
    [persistNotificationIds, refresh],
  );

  const snoozeTask = useCallback(
    async (id: number, minutes = 10): Promise<void> => {
      const task = tasks.find((item) => item.id === id) ?? (await getTask(id));
      if (!task) return;
      const fireAt = new Date(Date.now() + minutes * 60_000);
      const ids = await scheduleSnooze(taskForReminder(task), minutes);
      await updateTaskRow(id, { dueAt: fireAt.toISOString() }).catch(() => undefined);
      await setNotificationIds(id, ids);
      await refresh();
    },
    [refresh, tasks],
  );

  const removeTask = useCallback(
    async (id: number): Promise<void> => {
      const task = tasks.find((item) => item.id === id);
      if (task) await cancelNotifications(task);
      await deleteTaskRow(id);
      await refresh();
    },
    [cancelNotifications, refresh, tasks],
  );

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const saved = await saveSettings(patch);
    // Keep the API client in sync immediately; React effects run later and
    // Settings tests the connection right after saving.
    apiRef.current = new SmartDoApi(saved.serverUrl);
    setSettings(saved);
    if (saved.aiMode === 'phone') {
      setServerOnline(directKeyNames(saved).length > 0);
    }
    if (saved.notificationsEnabled) await configureNotifications();
    if (patch.remindBeforeMinutes !== undefined) {
      const rows = await listTasks();
      for (const task of rows) {
        if (task.kind === 'task' && task.status === 'pending' && task.dueAt) {
          const ids = await scheduleTaskReminders(task, saved.remindBeforeMinutes).catch(() => task.notificationIds);
          if (ids.join('|') !== task.notificationIds.join('|')) {
            await setNotificationIds(task.id, ids).catch(() => undefined);
          }
        }
      }
      await refresh();
    }
    return saved;
  }, [refresh]);

  const testServer = useCallback(
    async (config?: AppSettings) => {
      const current = config ?? settings;
      if (current.aiMode === 'phone') {
        const result = await testDirectAi(current).catch(() => ({ ok: false }));
        setServerOnline(result.ok);
        return result.ok;
      }
      const api = config ? new SmartDoApi(config.serverUrl) : apiRef.current;
      const ok = await api.ping().catch(() => false);
      setServerOnline(ok);
      return ok;
    },
    [settings],
  );

  const enableNotifications = useCallback(async () => {
    const granted = await configureNotifications();
    if (granted) {
      const saved = await saveSettings({ notificationsEnabled: true });
      setSettings(saved);
    }
    return granted;
  }, []);

  const sendTestAlarm = useCallback(async (seconds = 10) => {
    const granted = await configureNotifications();
    if (!granted) throw new Error('Notification permission not granted.');
    await scheduleTestAlarm(seconds);
  }, []);

  const openNotifSettings = useCallback(async () => {
    await openNotificationSettings();
  }, []);

  const openAlarmSettingsScreen = useCallback(async () => {
    await openAlarmSettings();
  }, []);

  const handleNotificationResponse = useCallback(
    async (response: any): Promise<number | null> => {
      const taskId = notificationResponseTaskId(response);
      if (!taskId) return null;
      const action = notificationActionId(response);
      try {
        if (action === ACTION_DONE) {
          await completeTask(taskId);
        } else if (action === ACTION_SNOOZE) {
          await snoozeTask(taskId, 10);
        }
      } catch (err) {
        console.warn('Notification action failed', err);
      }
      return taskId;
    },
    [completeTask, snoozeTask],
  );

  const clearData = useCallback(async () => {
    for (const task of tasks) await cancelNotifications(task);
    await clearAllTasks();
    await refresh();
  }, [cancelNotifications, refresh, tasks]);

  const stats = useMemo(() => (tasks.length ? computeStats(tasks) : EMPTY_STATS), [tasks]);

  const value = useMemo<TaskContextValue>(
    () => ({
      tasks,
      stats,
      loading,
      error,
      settings,
      serverOnline,
      refresh,
      parseText,
      addDrafts,
      addQuick,
      updateTask,
      completeTask,
      reopenTask,
      snoozeTask,
      removeTask,
      updateSettings,
      testServer,
      enableNotifications,
      sendTestAlarm,
      openNotificationSettings: openNotifSettings,
      openAlarmSettings: openAlarmSettingsScreen,
      handleNotificationResponse,
      clearData,
    }),
    [
      tasks,
      stats,
      loading,
      error,
      settings,
      serverOnline,
      refresh,
      parseText,
      addDrafts,
      addQuick,
      updateTask,
      completeTask,
      reopenTask,
      snoozeTask,
      removeTask,
      updateSettings,
      testServer,
      enableNotifications,
      sendTestAlarm,
      openNotifSettings,
      openAlarmSettingsScreen,
      handleNotificationResponse,
      clearData,
    ],
  );

  return <TaskContext.Provider value={value}>{children}</TaskContext.Provider>;
}

export function useTasks(): TaskContextValue {
  const context = useContext(TaskContext);
  if (!context) throw new Error('useTasks must be used inside TaskProvider');
  return context;
}

export { getNotificationPermission };
