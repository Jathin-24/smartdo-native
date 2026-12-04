import React, { useMemo, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { TaskCard } from '../components/TaskCard';
import { TaskEditor } from '../components/TaskEditor';
import { Button, Card, EmptyState, SectionTitle, StatCard } from '../components/ui';
import { computeStreak, filterTasks, sortTasks } from '../core/taskLogic';
import { useTasks } from '../state/TaskProvider';
import { useTheme } from '../theme';
import type { Task, TaskPatch } from '../types';

export function TodayScreen() {
  const { colors } = useTheme();
  const {
    tasks,
    stats,
    refresh,
    completeTask,
    reopenTask,
    snoozeTask,
    removeTask,
    updateTask,
    addQuick,
  } = useTasks();
  const [editing, setEditing] = useState<Task | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [quick, setQuick] = useState('');
  const [adding, setAdding] = useState(false);

  const today = useMemo(() => sortTasks(filterTasks(tasks, 'today')), [tasks]);
  const overdue = useMemo(() => sortTasks(filterTasks(tasks, 'overdue')), [tasks]);
  const streak = useMemo(() => computeStreak(tasks), [tasks]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  const quickAdd = async () => {
    const title = quick.trim();
    if (!title) return;
    setAdding(true);
    try {
      await addQuick(title);
      setQuick('');
    } finally {
      setAdding(false);
    }
  };

  const confirmDelete = (task: Task) => {
    Alert.alert('Delete item?', `“${task.title}” will be removed from this phone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => removeTask(task.id) },
    ]);
  };

  const saveEdit = async (patch: TaskPatch) => {
    if (!editing) return;
    await updateTask(editing.id, patch);
  };

  const renderTask = (task: Task) => (
    <TaskCard
      key={task.id}
      task={task}
      onToggle={() => (task.status === 'done' ? reopenTask(task.id) : completeTask(task.id))}
      onEdit={() => setEditing(task)}
      onDelete={() => confirmDelete(task)}
      onSnooze={() => snoozeTask(task.id, 10)}
    />
  );

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <Text style={[styles.date, { color: colors.muted }]}>
          {new Date().toLocaleDateString([], {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })}
        </Text>

        <View style={styles.stats}>
          <StatCard value={stats.today} label="due today" />
          <StatCard value={stats.overdue} label="overdue" alert />
          <StatCard value={stats.open} label="open" />
          <StatCard value={stats.doneLast7Days} label="done 7 days" />
        </View>

        <View
          style={[
            styles.quickCard,
            { backgroundColor: colors.card, borderColor: colors.line },
          ]}
        >
          <TextInput
            value={quick}
            onChangeText={setQuick}
            onSubmitEditing={quickAdd}
            placeholder="Quick add — type a task and press Add"
            placeholderTextColor={colors.muted}
            returnKeyType="done"
            style={[styles.quickInput, { color: colors.text }]}
          />
          <Button
            label={adding ? '…' : 'Add'}
            onPress={quickAdd}
            small
            disabled={adding || !quick.trim()}
          />
        </View>

        <Card style={{ marginTop: 10 }}>
          <View style={styles.streakHeader}>
            <View>
              <Text style={[styles.streakTitle, { color: colors.text }]}>🔥 {streak.current}-day streak</Text>
              <Text style={[styles.streakSub, { color: colors.muted }]}>
                Best {streak.best} day{streak.best === 1 ? '' : 's'} · complete tasks to keep it alive
              </Text>
            </View>
          </View>
          <View style={styles.streakDays}>
            {streak.days.map((day) => (
              <View key={day.key} style={styles.streakDay}>
                <View
                  style={[
                    styles.streakDot,
                    {
                      backgroundColor: day.count ? colors.accent : colors.cardAlt,
                      borderColor: day.count ? colors.accent : colors.line,
                    },
                  ]}
                >
                  <Text style={{ color: day.count ? colors.onAccent : colors.muted, fontSize: 11, fontWeight: '700' }}>
                    {day.count || '·'}
                  </Text>
                </View>
                <Text style={[styles.streakLabel, { color: colors.muted }]}>{day.label}</Text>
              </View>
            ))}
          </View>
        </Card>

        {overdue.length ? (
          <>
            <SectionTitle>Overdue</SectionTitle>
            <View style={styles.list}>{overdue.map(renderTask)}</View>
          </>
        ) : null}

        <SectionTitle>Today</SectionTitle>
        {today.length ? (
          <View style={styles.list}>{today.map(renderTask)}</View>
        ) : (
          <EmptyState
            icon="🎉"
            title="Nothing due today"
            body="Add something from the Add tab, or enjoy the clear day."
          />
        )}
      </ScrollView>

      <TaskEditor
        task={editing}
        visible={!!editing}
        onClose={() => setEditing(null)}
        onSave={saveEdit}
      />
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 28 },
  date: { fontSize: 13, fontWeight: '600', marginTop: 2, marginBottom: 10 },
  stats: { flexDirection: 'row', gap: 8, marginBottom: 2 },
  quickCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 13,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 6,
    marginTop: 10,
  },
  quickInput: { flex: 1, fontSize: 14, paddingVertical: 6 },
  streakHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  streakTitle: { fontSize: 16, fontWeight: '800' },
  streakSub: { fontSize: 12, marginTop: 2 },
  streakDays: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  streakDay: { alignItems: 'center', flex: 1 },
  streakDot: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  streakLabel: { fontSize: 11, marginTop: 4 },
  list: { gap: 8 },
});
