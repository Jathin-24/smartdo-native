import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { addDays, formatDue, fromDateTimeInput, pad2, startOfDay, toDateTimeInput } from '../core/datetime';
import { useTheme } from '../theme';
import { Button, Card, Chip } from './ui';

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function buildCalendar(base: Date): Date[] {
  const year = base.getFullYear();
  const month = base.getMonth();
  const total = daysInMonth(year, month);
  return Array.from({ length: total }, (_, i) => new Date(year, month, i + 1));
}

export function DateTimeField({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string; // YYYY-MM-DD HH:mm or ''
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const parsed = value ? new Date(fromDateTimeInput(value) || '') : null;
  const initial = parsed && !Number.isNaN(parsed.getTime()) ? parsed : new Date();
  const [monthCursor, setMonthCursor] = useState(new Date(initial.getFullYear(), initial.getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState<Date>(startOfDay(initial));
  const [hour, setHour] = useState(initial.getHours());
  const [minute, setMinute] = useState(initial.getMinutes() - (initial.getMinutes() % 5));

  const openPicker = () => {
    if (disabled) return;
    const base = parsed && !Number.isNaN(parsed.getTime()) ? parsed : new Date();
    const roundedMin = base.getMinutes() - (base.getMinutes() % 5);
    setMonthCursor(new Date(base.getFullYear(), base.getMonth(), 1));
    setSelectedDay(startOfDay(base));
    setHour(base.getHours());
    setMinute(roundedMin);
    setOpen(true);
  };

  const calendarDays = useMemo(() => buildCalendar(monthCursor), [monthCursor]);
  const monthLabel = monthCursor.toLocaleDateString([], { month: 'long', year: 'numeric' });

  const apply = () => {
    const d = new Date(selectedDay);
    d.setHours(hour, minute, 0, 0);
    onChange(toDateTimeInput(d.toISOString()));
    setOpen(false);
  };

  const display = value ? formatDue(fromDateTimeInput(value), new Date()) : 'No date / no alarm';

  const quick = (d: Date) => {
    setMonthCursor(new Date(d.getFullYear(), d.getMonth(), 1));
    setSelectedDay(startOfDay(d));
    setHour(d.getHours());
    setMinute(d.getMinutes() - (d.getMinutes() % 5));
  };

  const hours = Array.from({ length: 24 }, (_, i) => i);
  const minutes = Array.from({ length: 12 }, (_, i) => i * 5);

  return (
    <View>
      <Text style={[styles.label, { color: colors.muted }]}>{label}</Text>
      <Pressable
        onPress={openPicker}
        disabled={disabled}
        style={[
          styles.field,
          {
            borderColor: colors.line,
            backgroundColor: colors.card,
            opacity: disabled ? 0.45 : 1,
          },
        ]}
      >
        <Text style={{ color: value ? colors.text : colors.muted, fontSize: 15, flex: 1 }}>{display}</Text>
        <Text style={{ color: colors.accent, fontWeight: '700' }}>{value ? 'Change' : 'Pick'}</Text>
      </Pressable>
      <View style={styles.quickRow}>
        <Chip label="Today 6pm" onPress={() => { const d = new Date(); d.setHours(18,0,0,0); onChange(toDateTimeInput(d.toISOString())); }} />
        <Chip label="Tomorrow 9am" onPress={() => { const d = addDays(new Date(), 1); d.setHours(9,0,0,0); onChange(toDateTimeInput(d.toISOString())); }} />
        <Chip label="Clear" onPress={() => onChange('')} />
      </View>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.overlay}>
          <Card style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.line }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: colors.text }]}>Pick date & time</Text>
              <Button label="Close" variant="ghost" small onPress={() => setOpen(false)} />
            </View>

            <View style={styles.quickRow}>
              <Chip label="In 1 hour" onPress={() => { const d = new Date(); d.setSeconds(0, 0); d.setMinutes(d.getMinutes() + 60); quick(d); }} />
              <Chip label="Tomorrow 9am" onPress={() => { const d = addDays(new Date(), 1); d.setHours(9,0,0,0); quick(d); }} />
              <Chip label="Next week" onPress={() => { const d = addDays(new Date(), 7); d.setHours(9,0,0,0); quick(d); }} />
            </View>

            <View style={styles.monthNav}>
              <Button label="‹" variant="secondary" small onPress={() => setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1))} />
              <Text style={{ color: colors.text, fontWeight: '700' }}>{monthLabel}</Text>
              <Button label="›" variant="secondary" small onPress={() => setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 1))} />
            </View>

            <View style={styles.dayGrid}>
              {calendarDays.map((d) => {
                const active = d.toDateString() === selectedDay.toDateString();
                const isToday = d.toDateString() === new Date().toDateString();
                return (
                  <Pressable
                    key={d.toISOString()}
                    onPress={() => setSelectedDay(d)}
                    style={[
                      styles.dayCell,
                      {
                        backgroundColor: active ? colors.accent : 'transparent',
                        borderColor: isToday ? colors.accent : 'transparent',
                      },
                    ]}
                  >
                    <Text style={{ color: active ? colors.onAccent : colors.text, fontWeight: active ? '700' : '500' }}>
                      {d.getDate()}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.subLabel, { color: colors.muted }]}>Time</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.timeRow}>
              {hours.map((h) => (
                <Chip key={`h-${h}`} label={pad2(h)} active={hour === h} onPress={() => setHour(h)} />
              ))}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.timeRow}>
              {minutes.map((m) => (
                <Chip key={`m-${m}`} label={`:${pad2(m)}`} active={minute === m} onPress={() => setMinute(m)} />
              ))}
            </ScrollView>

            <Text style={[styles.preview, { color: colors.muted }]}>
              Selected: {selectedDay.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} {pad2(hour)}:{pad2(minute)}
            </Text>

            <View style={styles.footer}>
              <Button label="Clear" variant="secondary" onPress={() => { onChange(''); setOpen(false); }} style={{ flex: 1 }} />
              <Button label="Set alarm" onPress={apply} style={{ flex: 2 }} />
            </View>
          </Card>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12, fontWeight: '700', marginTop: 14, marginBottom: 6, textTransform: 'uppercase' },
  field: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 20 },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  sheetTitle: { fontSize: 18, fontWeight: '800' },
  monthNav: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, marginBottom: 8 },
  dayGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  dayCell: { width: '13%', aspectRatio: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  subLabel: { fontSize: 12, fontWeight: '700', marginTop: 12, marginBottom: 6, textTransform: 'uppercase' },
  timeRow: { gap: 6, paddingVertical: 2 },
  preview: { fontSize: 13, marginTop: 10 },
  footer: { flexDirection: 'row', gap: 10, marginTop: 14 },
});