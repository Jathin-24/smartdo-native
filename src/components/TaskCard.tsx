import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDue, isOverdue } from '../core/datetime';
import { useTheme } from '../theme';
import type { Task } from '../types';

export function TaskCard({
  task,
  onToggle,
  onEdit,
  onDelete,
  onSnooze,
}: {
  task: Task;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onSnooze?: () => void;
}) {
  const { colors } = useTheme();
  const done = task.status === 'done';
  const overdue = !done && task.kind === 'task' && isOverdue(task.dueAt);
  const priorityColor =
    task.priority === 'urgent' ? colors.bad : task.priority === 'high' ? colors.warn : colors.muted;

  return (
    <View
      style={[
        styles.row,
        {
          backgroundColor: colors.card,
          borderColor: overdue ? colors.bad : colors.line,
          borderLeftWidth: overdue ? 4 : 1,
        },
      ]}
    >
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        onPress={onToggle}
        style={[
          styles.checkbox,
          {
            borderColor: done ? colors.ok : colors.line,
            backgroundColor: done ? colors.ok : 'transparent',
          },
        ]}
      >
        {done ? <Text style={styles.checkmark}>✓</Text> : null}
      </Pressable>

      <View style={styles.body}>
        <Text
          style={[
            styles.title,
            { color: done ? colors.muted : colors.text },
            done && styles.doneTitle,
          ]}
        >
          {task.kind === 'note' ? '📝 ' : ''}
          {task.title}
        </Text>
        {task.notes ? (
          <Text style={[styles.notes, { color: colors.muted }]} numberOfLines={3}>
            {task.notes}
          </Text>
        ) : null}

        <View style={styles.meta}>
          {task.dueAt ? (
            <Text style={[styles.metaText, { color: overdue ? colors.bad : colors.muted }]}>
              {overdue ? '⚠ Overdue · ' : '⏰ '}
              {formatDue(task.dueAt)}
            </Text>
          ) : null}
          {task.priority !== 'normal' ? (
            <Text style={[styles.badge, { color: priorityColor, borderColor: priorityColor }]}>
              {task.priority}
            </Text>
          ) : null}
          {task.recurrence !== 'none' ? (
            <Text style={[styles.metaText, { color: colors.muted }]}>↻ {task.recurrence}</Text>
          ) : null}
          {task.tags.map((tag) => (
            <Text
              key={tag}
              style={[styles.badge, { color: colors.muted, borderColor: colors.line }]}
            >
              #{tag}
            </Text>
          ))}
        </View>
      </View>

      <View style={styles.actions}>
        <Pressable
          accessibilityLabel="Edit task"
          onPress={onEdit}
          hitSlop={8}
          style={styles.actionButton}
        >
          <Text style={[styles.action, { color: colors.muted }]}>✎</Text>
        </Pressable>
        {!done && onSnooze ? (
          <Pressable
            accessibilityLabel="Snooze 10 minutes"
            onPress={onSnooze}
            hitSlop={8}
            style={styles.actionButton}
          >
            <Text style={[styles.action, { color: colors.muted }]}>⏰</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityLabel="Delete task"
          onPress={onDelete}
          hitSlop={8}
          style={styles.actionButton}
        >
          <Text style={[styles.action, { color: colors.muted }]}>✕</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 12,
    gap: 10,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    marginTop: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkmark: { color: '#fff', fontSize: 14, fontWeight: '900', marginTop: -1 },
  body: { flex: 1, minWidth: 0 },
  title: { fontSize: 15.5, fontWeight: '600', lineHeight: 21 },
  doneTitle: { textDecorationLine: 'line-through' },
  notes: { fontSize: 13, lineHeight: 18, marginTop: 3 },
  meta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 5,
  },
  metaText: { fontSize: 12, fontWeight: '500' },
  badge: {
    fontSize: 11,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 1,
    overflow: 'hidden',
    textTransform: 'lowercase',
  },
  actions: { flexDirection: 'row', alignItems: 'center' },
  actionButton: { paddingHorizontal: 3, paddingVertical: 4 },
  action: { fontSize: 17 },
});
