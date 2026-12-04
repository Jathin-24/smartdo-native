import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { DateTimeField } from './DateTimeField';
import { useSafeArea } from './safeArea';
import { fromDateTimeInput, toDateTimeInput } from '../core/datetime';
import { useTheme } from '../theme';
import type { Priority, Recurrence, Task, TaskPatch } from '../types';
import { Button, Chip } from './ui';

const PRIORITIES: Priority[] = ['low', 'normal', 'high', 'urgent'];
const RECURRENCES: Recurrence[] = ['none', 'daily', 'weekly', 'monthly'];

export function TaskEditor({
  task,
  visible,
  onClose,
  onSave,
}: {
  task: Task | null;
  visible: boolean;
  onClose: () => void;
  onSave: (patch: TaskPatch) => Promise<void>;
}) {
  const { colors } = useTheme();
  const insets = useSafeArea();
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [due, setDue] = useState('');
  const [priority, setPriority] = useState<Priority>('normal');
  const [recurrence, setRecurrence] = useState<Recurrence>('none');
  const [kind, setKind] = useState<'task' | 'note'>('task');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible || !task) return;
    setTitle(task.title);
    setNotes(task.notes);
    setDue(toDateTimeInput(task.dueAt));
    setPriority(task.priority);
    setRecurrence(task.recurrence);
    setKind(task.kind);
    setError('');
    setSaving(false);
  }, [task, visible]);

  // DateTimeField handles quick picks.

  const save = async () => {
    if (!title.trim()) {
      setError('Give the task a title.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave({
        title: title.trim(),
        notes,
        kind,
        priority,
        recurrence,
        dueAt: kind === 'note' ? null : fromDateTimeInput(due),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, backgroundColor: colors.bg }}
      >
        <ScrollView
          contentContainerStyle={{
            padding: 18,
            paddingTop: insets.top + 18,
            paddingBottom: insets.bottom + 30,
          }}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]}>Edit item</Text>
            <Button label="Close" onPress={onClose} variant="ghost" small />
          </View>

          <Text style={[styles.label, { color: colors.muted }]}>Title</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            maxLength={300}
            placeholder="What needs doing?"
            placeholderTextColor={colors.muted}
            style={[
              styles.input,
              { color: colors.text, borderColor: colors.line, backgroundColor: colors.card },
            ]}
          />

          <Text style={[styles.label, { color: colors.muted }]}>Notes</Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            multiline
            maxLength={4000}
            placeholder="Optional details"
            placeholderTextColor={colors.muted}
            style={[
              styles.input,
              styles.textarea,
              { color: colors.text, borderColor: colors.line, backgroundColor: colors.card },
            ]}
          />

          <DateTimeField
            label="Due date & alarm"
            value={due}
            onChange={setDue}
            disabled={kind === 'note'}
          />

          <Text style={[styles.label, { color: colors.muted }]}>Type</Text>
          <View style={styles.chips}>
            <Chip label="Task" active={kind === 'task'} onPress={() => setKind('task')} />
            <Chip label="Note" active={kind === 'note'} onPress={() => setKind('note')} />
          </View>

          <Text style={[styles.label, { color: colors.muted }]}>Priority</Text>
          <View style={styles.chips}>
            {PRIORITIES.map((item) => (
              <Chip
                key={item}
                label={item}
                active={priority === item}
                onPress={() => setPriority(item)}
              />
            ))}
          </View>

          <Text style={[styles.label, { color: colors.muted }]}>Repeats</Text>
          <View style={styles.chips}>
            {RECURRENCES.map((item) => (
              <Chip
                key={item}
                label={item}
                active={recurrence === item}
                onPress={() => setRecurrence(item)}
              />
            ))}
          </View>

          {error ? <Text style={[styles.error, { color: colors.bad }]}>{error}</Text> : null}

          <View style={styles.footer}>
            <Button label="Cancel" onPress={onClose} variant="secondary" style={{ flex: 1 }} />
            <Button label="Save changes" onPress={save} loading={saving} style={{ flex: 2 }} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: { fontSize: 23, fontWeight: '800' },
  label: { fontSize: 12, fontWeight: '700', marginTop: 14, marginBottom: 6, textTransform: 'uppercase' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15 },
  textarea: { minHeight: 84, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  error: { fontSize: 13, marginTop: 12 },
  footer: { flexDirection: 'row', gap: 10, marginTop: 22 },
});
