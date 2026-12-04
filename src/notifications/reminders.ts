/**
 * Native local notifications backed by expo-notifications.
 * All scheduling is best-effort: a failure on one identifier must not block
 * the remaining reminders.
 */
import * as Notifications from 'expo-notifications';
import { Linking, Platform } from 'react-native';
import type { Task } from '../types';
import { DEFAULT_REMIND_BEFORE } from '../config';
import { reminderPlan } from '../core/taskLogic';

export const REMINDERS_CHANNEL_ID = 'reminders';
export const ALARMS_CHANNEL_ID = 'alarms';
export const TASK_ACTION_CATEGORY = 'smartdo-task-actions';
export const ACTION_DONE = 'smartdo-done';
export const ACTION_SNOOZE = 'smartdo-snooze';
const SNOOZE_MINUTES = 10;

// SDK 58 handler shape: banner/list/sound are opt-in, badge is left alone.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

function isGranted(status: Notifications.NotificationPermissionsStatus): boolean {
  if (status.granted) return true;

  const iosStatus = status.ios?.status;
  return (
    iosStatus === Notifications.IosAuthorizationStatus.AUTHORIZED ||
    iosStatus === Notifications.IosAuthorizationStatus.PROVISIONAL ||
    iosStatus === Notifications.IosAuthorizationStatus.EPHEMERAL
  );
}

function dateTrigger(
  date: Date,
  channelId: string = REMINDERS_CHANNEL_ID,
): Notifications.DateTriggerInput {
  return {
    type: Notifications.SchedulableTriggerInputTypes.DATE,
    date,
    ...(Platform.OS === 'android' ? { channelId } : {}),
  };
}

/**
 * Ensure Android channels and action category exist. The channel is created
 * before the permission prompt because Android 13 only shows the prompt once a
 * channel exists.
 */
export async function configureNotifications(): Promise<boolean> {
  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync(REMINDERS_CHANNEL_ID, {
        name: 'Reminders',
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
        vibrationPattern: [0, 250, 250, 250],
        enableVibrate: true,
        showBadge: true,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        description: 'Advance reminders before a task is due.',
      });
    } catch {
      // Best-effort; continue with the alarm channel / permission check.
    }

    try {
      await Notifications.setNotificationChannelAsync(ALARMS_CHANNEL_ID, {
        name: 'Task alarms',
        importance: Notifications.AndroidImportance.MAX,
        sound: 'default',
        vibrationPattern: [0, 500, 250, 500, 250, 500],
        enableVibrate: true,
        showBadge: true,
        bypassDnd: false,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        audioAttributes: {
          usage: Notifications.AndroidAudioUsage.ALARM,
          contentType: Notifications.AndroidAudioContentType.SONIFICATION,
        },
        description: 'Loud due-time alarms for SmartDo tasks.',
      });
    } catch {
      // Best-effort.
    }
  }

  try {
    await Notifications.setNotificationCategoryAsync(TASK_ACTION_CATEGORY, [
      {
        identifier: ACTION_DONE,
        buttonTitle: 'Mark done',
        options: { opensAppToForeground: true },
      },
      {
        identifier: ACTION_SNOOZE,
        buttonTitle: 'Snooze 10m',
        options: { opensAppToForeground: true },
      },
    ]);
  } catch {
    // Best-effort.
  }

  if (await getNotificationPermission()) return true;

  try {
    const status = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: false,
        allowSound: true,
      },
    });
    return isGranted(status);
  } catch {
    return false;
  }
}

export async function getNotificationPermission(): Promise<boolean> {
  try {
    const status = await Notifications.getPermissionsAsync();
    return isGranted(status);
  } catch {
    return false;
  }
}

/** Open the OS settings page most likely to fix notification/alarm delivery. */
export async function openNotificationSettings(): Promise<void> {
  try {
    if (Platform.OS === 'android') {
      // App notification settings are the most actionable screen on Android.
      await Linking.openSettings();
      return;
    }
    await Linking.openSettings();
  } catch {
    // Ignore; the caller shows guidance.
  }
}

export async function openAlarmSettings(): Promise<void> {
  try {
    if (Platform.OS === 'android') {
      // Best-effort: exact alarm settings page on Android 12+. Falls back to app settings.
      // @ts-ignore sendIntent exists on Android RN but typing varies by version.
      if (typeof (Linking as any).sendIntent === 'function') {
        await (Linking as any).sendIntent('android.settings.REQUEST_SCHEDULE_EXACT_ALARM', [
          { key: 'android.provider.extra.APP_PACKAGE', value: 'com.smartdo.mobile' },
        ]);
        return;
      }
    }
  } catch {
    // Fall through to app settings.
  }
  await openNotificationSettings();
}

export async function cancelTaskReminders(
  task: Pick<Task, 'notificationIds'>,
): Promise<void> {
  const ids = task.notificationIds ?? [];
  await Promise.all(
    ids.map(async (id) => {
      try {
        await Notifications.cancelScheduledNotificationAsync(id);
      } catch {
        // Already delivered or unknown identifier: nothing to cancel.
      }
    }),
  );
}

/**
 * Replace a task's reminders with a "before" notification (when applicable)
 * and the notification at the due time. Returns the new identifiers so the
 * caller can persist them on the task.
 */
export async function scheduleTaskReminders(
  task: Task,
  remindBeforeMinutes: number = DEFAULT_REMIND_BEFORE,
): Promise<string[]> {
  await cancelTaskReminders(task);

  const plan = reminderPlan(task, remindBeforeMinutes);
  const identifiers: string[] = [];

  for (const item of plan) {
    try {
      const identifier = await Notifications.scheduleNotificationAsync({
        content: {
          title: task.title,
          body: item.body,
          sound: 'default',
          data: { taskId: task.id, kind: item.channel },
          categoryIdentifier: TASK_ACTION_CATEGORY,
          ...(Platform.OS === 'android'
            ? {
                priority:
                  item.channel === 'alarms'
                    ? Notifications.AndroidNotificationPriority.MAX
                    : Notifications.AndroidNotificationPriority.HIGH,
                vibrate: item.channel === 'alarms' ? [0, 500, 250, 500, 250, 500] : [0, 250, 250, 250],
              }
            : {}),
        },
        trigger: dateTrigger(item.fireAt, item.channel === 'alarms' ? ALARMS_CHANNEL_ID : REMINDERS_CHANNEL_ID),
      });
      identifiers.push(identifier);
    } catch (err) {
      console.warn('Could not schedule reminder', err);
    }
  }

  return identifiers;
}

export async function scheduleSnooze(
  task: Task,
  minutes: number = SNOOZE_MINUTES,
): Promise<string[]> {
  await cancelTaskReminders(task);

  const fireAt = new Date(Date.now() + minutes * 60_000);
  const identifier = await Notifications.scheduleNotificationAsync({
    content: {
      title: task.title,
      body: `Snoozed ${minutes} minutes`,
      sound: 'default',
      data: { taskId: task.id, kind: 'snooze' },
      categoryIdentifier: TASK_ACTION_CATEGORY,
      ...(Platform.OS === 'android'
        ? {
            priority: Notifications.AndroidNotificationPriority.HIGH,
            vibrate: [0, 250, 250, 250],
          }
        : {}),
    },
    trigger: dateTrigger(fireAt, REMINDERS_CHANNEL_ID),
  });

  return [identifier];
}

/** Schedule a quick test alarm so the user can verify sound/vibration/actions. */
export async function scheduleTestAlarm(seconds = 10): Promise<string> {
  await configureNotifications();
  const fireAt = new Date(Date.now() + seconds * 1000);
  return Notifications.scheduleNotificationAsync({
    content: {
      title: 'SmartDo alarm test',
      body: `This test alarm fired after ${seconds} seconds.`,
      sound: 'default',
      data: { kind: 'test' },
      categoryIdentifier: TASK_ACTION_CATEGORY,
      ...(Platform.OS === 'android'
        ? {
            priority: Notifications.AndroidNotificationPriority.MAX,
            vibrate: [0, 500, 250, 500, 250, 500],
          }
        : {}),
    },
    trigger: dateTrigger(fireAt, ALARMS_CHANNEL_ID),
  });
}

/** Safely pull a numeric task id out of a notification response payload. */
export function notificationResponseTaskId(
  response: Notifications.NotificationResponse,
): number | null {
  const raw = response?.notification?.request?.content?.data?.taskId;

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.trunc(raw);
  }

  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return Math.trunc(parsed);
  }

  return null;
}

export function notificationActionId(response: Notifications.NotificationResponse): string {
  return response?.actionIdentifier ?? Notifications.DEFAULT_ACTION_IDENTIFIER;
}
