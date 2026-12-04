import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { DateTimeField } from '../components/DateTimeField';
import { Button, Card, Chip, SectionTitle } from '../components/ui';
import { fromDateTimeInput, toDateTimeInput } from '../core/datetime';
import { useTasks } from '../state/TaskProvider';
import { useTheme } from '../theme';
import type { DraftTask, Priority } from '../types';

const PRIORITIES: Priority[] = ['low', 'normal', 'high', 'urgent'];
const EXAMPLES = [
  'Call Ravi tomorrow 5pm',
  'Submit report by Friday 6pm',
  'Pay electricity bill on 10 Dec',
  'Meeting with Ananya tomorrow at 4pm, pay bill by Friday',
];

export function CaptureScreen({ onSaved }: { onSaved: () => void }) {
  const { colors } = useTheme();
  const { parseText, addDrafts } = useTasks();
  const [text, setText] = useState('');
  const [review, setReview] = useState(true);
  const [drafts, setDrafts] = useState<DraftTask[]>([]);
  const [source, setSource] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const patchDraft = (index: number, patch: Partial<DraftTask>) => {
    setDrafts((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const understand = async () => {
    const clean = text.trim();
    if (!clean) {
      setError('Type or paste something first.');
      return;
    }
    setBusy(true);
    setError('');
    setWarnings([]);
    setDrafts([]);
    try {
      const result = await parseText(clean);
      const label =
        result.source === 'ai'
          ? `AI · ${result.provider ?? 'provider'}${result.model ? ` · ${result.model}` : ''}`
          : result.source === 'rules' || result.source === 'rules-fallback'
            ? 'Offline parser (AI not used)'
            : result.source;
      setSource(label);
      setWarnings(result.warnings);
      if (!result.items.length) {
        setError('No tasks recognised. Try adding a date or time.');
        return;
      }
      if (review) {
        setDrafts(result.items);
      } else {
        const saved = await addDrafts(result.items);
        setText('');
        setSource('');
        setWarnings([]);
        onSaved();
        setError(`Saved ${saved.length} item${saved.length === 1 ? '' : 's'} locally.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const saveAll = async () => {
    if (!drafts.length) return;
    setBusy(true);
    setError('');
    try {
      const saved = await addDrafts(drafts);
      setDrafts([]);
      setText('');
      setWarnings([]);
      setSource('');
      onSaved();
      setError(`Saved ${saved.length} item${saved.length === 1 ? '' : 's'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1 }}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card>
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            maxLength={8000}
            placeholder={'Type or paste anything — a task, a WhatsApp message, an email…\n\ne.g. “Call Ravi tomorrow 5pm, submit report by Friday”'}
            placeholderTextColor={colors.muted}
            style={[styles.textarea, { color: colors.text }]}
          />
          <View style={styles.reviewRow}>
            <Text style={[styles.reviewText, { color: colors.muted }]}>
              Review before saving
            </Text>
            <Switch value={review} onValueChange={setReview} />
          </View>
          <Button
            label={review ? 'Understand & review' : 'Understand & save'}
            onPress={understand}
            loading={busy}
          />
          {source ? <Text style={[styles.source, { color: colors.muted }]}>{source}</Text> : null}
          {warnings.map((warning) => (
            <Text key={warning} style={[styles.warning, { color: colors.warn }]}>
              ⚠ {warning}
            </Text>
          ))}
          {error ? <Text style={[styles.error, { color: colors.bad }]}>{error}</Text> : null}
        </Card>

        <View style={styles.examples}>
          {EXAMPLES.map((example) => (
            <Chip key={example} label={example} onPress={() => setText(example)} />
          ))}
        </View>

        {drafts.length ? (
          <>
            <SectionTitle>Review {drafts.length} item{drafts.length === 1 ? '' : 's'}</SectionTitle>
            {drafts.map((draft, index) => (
              <Card key={`${draft.title}-${index}`} style={styles.draft}>
                <TextInput
                  value={draft.title}
                  onChangeText={(value) => patchDraft(index, { title: value })}
                  maxLength={300}
                  placeholder="Title"
                  placeholderTextColor={colors.muted}
                  style={[
                    styles.input,
                    { color: colors.text, borderColor: colors.line, backgroundColor: colors.bg },
                  ]}
                />
                <DateTimeField
                  label="Due date & alarm"
                  value={toDateTimeInput(draft.dueAt)}
                  onChange={(value) => patchDraft(index, { dueAt: fromDateTimeInput(value) })}
                  disabled={draft.kind === 'note'}
                />
                <View style={styles.chips}>
                  {PRIORITIES.map((priority) => (
                    <Chip
                      key={priority}
                      label={priority}
                      active={draft.priority === priority}
                      onPress={() => patchDraft(index, { priority })}
                    />
                  ))}
                </View>
                <View style={styles.chips}>
                  <Chip
                    label="Task"
                    active={draft.kind === 'task'}
                    onPress={() => patchDraft(index, { kind: 'task' })}
                  />
                  <Chip
                    label="Note"
                    active={draft.kind === 'note'}
                    onPress={() => patchDraft(index, { kind: 'note', dueAt: null })}
                  />
                  <Chip label="Remove" onPress={() => setDrafts((prev) => prev.filter((_, i) => i !== index))} />
                </View>
                {draft.warnings.map((warning) => (
                  <Text key={warning} style={[styles.warning, { color: colors.warn }]}>
                    ⚠ {warning}
                  </Text>
                ))}
              </Card>
            ))}
            <View style={styles.footer}>
              <Button
                label="Discard"
                variant="secondary"
                onPress={() => setDrafts([])}
                style={{ flex: 1 }}
              />
              <Button
                label={`Save ${drafts.length}`}
                onPress={saveAll}
                loading={busy}
                style={{ flex: 2 }}
              />
            </View>
          </>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 30 },
  textarea: { minHeight: 130, fontSize: 16, lineHeight: 23, textAlignVertical: 'top', padding: 2 },
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    marginBottom: 12,
  },
  reviewText: { fontSize: 13.5 },
  source: { fontSize: 12.5, marginTop: 9 },
  warning: { fontSize: 12.5, marginTop: 6, lineHeight: 18 },
  error: { fontSize: 13, marginTop: 8, lineHeight: 19 },
  examples: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  draft: { marginBottom: 10 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
    marginBottom: 8,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 4 },
  footer: { flexDirection: 'row', gap: 10, marginTop: 8 },
});
