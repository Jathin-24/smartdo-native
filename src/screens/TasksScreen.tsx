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
import { Chip, EmptyState, SectionTitle } from '../components/ui';
import { filterTasks, groupByDay, sortTasks } from '../core/taskLogic';
import { useTasks } from '../state/TaskProvider';
import { useTheme } from '../theme';
import type { Task, TaskPatch, ViewKey } from '../types';

const MODES: Array<{ key: ViewKey; label: string }> = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'nodate', label: 'No date' },
  { key: 'notes', label: 'Notes' },
  { key: 'done', label: 'Done' },
];

const EMPTY: Record<string, { icon: string; title: string; body: string }> = {
  upcoming: {
    icon: '🗓️',
    title: 'Nothing scheduled ahead',
    body: 'Add a task with a date and it will appear here.',
  },
  overdue: { icon: '✅', title: 'Nothing overdue', body: 'You are all caught up.' },
  nodate: { icon: '📥', title: 'No undated tasks', body: 'Everything has a date.' },
  notes: { icon: '📝', title: 'No notes yet', body: 'Capture a thought and keep it here.' },
  done: { icon: '🏁', title: 'Nothing completed yet', body: 'Finished tasks will collect here.' },
};

export function TasksScreen() {
  const { colors } = useTheme();
  const {
    tasks,
    refresh,
    completeTask,
    reopenTask,
    snoozeTask,
    removeTask,
    updateTask,
  } = useTasks();
  const [mode, setMode] = useState<ViewKey>('upcoming');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Task | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const filtered = useMemo(
    () => sortTasks(filterTasks(tasks, mode, query)),
    [tasks, mode, query],
  );

  const groups = useMemo(() => {
    if (mode === 'upcoming' || mode === 'overdue') return groupByDay(filtered);
    return [{ key: 'all', title: '', data: filtered }];
  }, [filtered, mode]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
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

  const empty = EMPTY[mode] ?? EMPTY.upcoming;

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.chips}>
          {MODES.map((item) => (
            <Chip
              key={item.key}
              label={item.label}
              active={mode === item.key}
              onPress={() => setMode(item.key)}
            />
          ))}
        </View>

        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search tasks, notes, tags…"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          style={[
            styles.search,
            { color: colors.text, borderColor: colors.line, backgroundColor: colors.card },
          ]}
        />

        {filtered.length ? (
          groups.map((group) => (
            <View key={group.key}>
              {group.title ? <SectionTitle>{group.title}</SectionTitle> : null}
              <View style={styles.list}>{group.data.map(renderTask)}</View>
            </View>
          ))
        ) : (
          <EmptyState icon={empty.icon} title={empty.title} body={empty.body} />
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  search: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginTop: 12,
  },
  list: { gap: 8 },
});
