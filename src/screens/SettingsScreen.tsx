import React, { useEffect, useState } from 'react';
import { Alert, AppState, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { directKeyNames } from '../ai/direct';
import { SmartDoApi } from '../api/client';
import { Button, Card, Chip, Dot, SectionTitle } from '../components/ui';
import { APP_VERSION } from '../config';
import { ALARMS_CHANNEL_ID } from '../notifications/reminders';
import { useTasks } from '../state/TaskProvider';
import { useTheme } from '../theme';
import type { AiMode, SystemStatus } from '../types';

const REMIND_OPTIONS = [0, 5, 10, 15, 30, 60];

export function SettingsScreen() {
  const { colors } = useTheme();
  const {
    settings,
    serverOnline,
    updateSettings,
    testServer,
    enableNotifications,
    sendTestAlarm,
    openNotificationSettings,
    openAlarmSettings,
    clearData,
  } = useTasks();
  const [url, setUrl] = useState(settings.serverUrl);
  const [keys, setKeys] = useState({
    groq: settings.groqApiKey,
    gemini: settings.geminiApiKey,
    openrouter: settings.openrouterApiKey,
    ollama: settings.ollamaApiKey,
  });
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [notifGranted, setNotifGranted] = useState<boolean | null>(null);
  const [alarmImportance, setAlarmImportance] = useState<number | null>(null);

  useEffect(() => setUrl(settings.serverUrl), [settings.serverUrl]);
  useEffect(() => {
    setKeys({
      groq: settings.groqApiKey,
      gemini: settings.geminiApiKey,
      openrouter: settings.openrouterApiKey,
      ollama: settings.ollamaApiKey,
    });
  }, [
    settings.groqApiKey,
    settings.geminiApiKey,
    settings.openrouterApiKey,
    settings.ollamaApiKey,
  ]);

  useEffect(() => {
    const refresh = () => {
      Notifications.getPermissionsAsync()
        .then((s) =>
          setNotifGranted(
            s.granted || s.ios?.status === Notifications.IosAuthorizationStatus.AUTHORIZED,
          ),
        )
        .catch(() => setNotifGranted(null));
      if (Platform.OS === 'android') {
        Notifications.getNotificationChannelAsync(ALARMS_CHANNEL_ID)
          .then((channel) => setAlarmImportance(channel?.importance ?? null))
          .catch(() => setAlarmImportance(null));
      }
    };
    refresh();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => sub.remove();
  }, []);

  const patchKey = (name: keyof typeof keys, value: string) => {
    setKeys((prev) => ({ ...prev, [name]: value }));
  };

  const saveAndTestServer = async () => {
    setBusy(true);
    setMessage('');
    try {
      const saved = await updateSettings({ serverUrl: url, aiMode: 'server' });
      const ok = await testServer(saved);
      if (ok) {
        const next = await new SmartDoApi(saved.serverUrl).status();
        setStatus(next);
        setMessage('Connected to SmartDo server.');
      } else {
        setStatus(null);
        setMessage('Could not reach the server. The app will use the offline parser.');
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const saveAndTestPhone = async () => {
    setBusy(true);
    setMessage('');
    try {
      const saved = await updateSettings({
        aiMode: 'phone',
        groqApiKey: keys.groq,
        geminiApiKey: keys.gemini,
        openrouterApiKey: keys.openrouter,
        ollamaApiKey: keys.ollama,
      });
      setStatus(null);
      const ok = await testServer(saved);
      setMessage(
        ok
          ? 'Phone AI is ready. No server or laptop is needed.'
          : 'Keys saved, but the test failed. Check your internet connection or try another key. The offline parser still works.',
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const chooseMode = async (mode: AiMode) => {
    const saved = await updateSettings({ aiMode: mode });
    setMessage(
      mode === 'phone'
        ? 'Phone AI selected. Add at least one free provider key below.'
        : 'SmartDo server selected. Enter the server URL below.',
    );
    if (mode === 'server') {
      const ok = await testServer(saved);
      setMessage(
        ok
          ? 'Connected to SmartDo server.'
          : 'Server is not reachable right now. The app will use the offline parser.',
      );
    }
  };

  const askNotifications = async () => {
    const granted = await enableNotifications();
    setNotifGranted(granted);
    if (granted && Platform.OS === 'android') {
      const channel = await Notifications.getNotificationChannelAsync(ALARMS_CHANNEL_ID).catch(
        () => null,
      );
      setAlarmImportance(channel?.importance ?? null);
    }
    setMessage(
      granted
        ? 'Notifications enabled. New tasks will schedule reminders and alarms on this phone.'
        : 'Notification permission was not granted. Open notification settings and allow SmartDo notifications.',
    );
  };

  const sendTest = async () => {
    try {
      const granted = await enableNotifications();
      setNotifGranted(granted);
      if (!granted) {
        setMessage('Notification permission was not granted. Open notification settings and allow it.');
        return;
      }
      await sendTestAlarm(10);
      setMessage('Test alarm scheduled for 10 seconds. Lock your phone or wait here to hear it.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const confirmClear = () => {
    Alert.alert(
      'Delete all local data?',
      'This removes every task and reminder stored on this phone. The server is not changed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete everything',
          style: 'destructive',
          onPress: async () => {
            await clearData();
            setMessage('All local tasks were deleted.');
          },
        },
      ],
    );
  };

  const phoneMode = settings.aiMode === 'phone';
  const keyCount = directKeyNames(settings).length;
  const statusText = phoneMode
    ? keyCount
      ? serverOnline === false
        ? 'Phone AI could not be reached. Offline parser is still available.'
        : `${keyCount} free provider key${keyCount === 1 ? '' : 's'} saved on this phone`
      : 'No free AI key yet — offline parser works'
    : serverOnline === null
      ? 'Not checked yet'
      : serverOnline
        ? 'Server online'
        : 'Offline — local parser and local notifications still work';

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <SectionTitle>AI engine</SectionTitle>
      <Card>
        <View style={styles.row}>
          <Dot
            state={
              phoneMode
                ? keyCount
                  ? serverOnline === false
                    ? 'warn'
                    : 'ok'
                  : 'idle'
                : serverOnline === null
                  ? 'idle'
                  : serverOnline
                    ? 'ok'
                    : 'bad'
            }
          />
          <Text style={[styles.rowText, { color: colors.muted }]}>{statusText}</Text>
        </View>
        <Text style={[styles.body, { color: colors.text, marginTop: 6 }]}>
          Choose where the AI runs. Tasks and reminders always stay on this phone.
        </Text>
        <View style={styles.chips}>
          <Chip
            label="Phone · free keys"
            active={phoneMode}
            onPress={() => void chooseMode('phone')}
          />
          <Chip
            label="SmartDo server"
            active={!phoneMode}
            onPress={() => void chooseMode('server')}
          />
        </View>

        {phoneMode ? (
          <>
            <Text style={[styles.label, { color: colors.muted }]}>Free provider keys</Text>
            <TextInput
              value={keys.groq}
              onChangeText={(value) => patchKey('groq', value)}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              placeholder="Groq key (gsk_...)"
              placeholderTextColor={colors.muted}
              style={[
                styles.input,
                styles.keyInput,
                { color: colors.text, borderColor: colors.line, backgroundColor: colors.bg },
              ]}
            />
            <TextInput
              value={keys.gemini}
              onChangeText={(value) => patchKey('gemini', value)}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              placeholder="Google Gemini key"
              placeholderTextColor={colors.muted}
              style={[
                styles.input,
                styles.keyInput,
                { color: colors.text, borderColor: colors.line, backgroundColor: colors.bg },
              ]}
            />
            <TextInput
              value={keys.openrouter}
              onChangeText={(value) => patchKey('openrouter', value)}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              placeholder="OpenRouter key (sk-or-...)"
              placeholderTextColor={colors.muted}
              style={[
                styles.input,
                styles.keyInput,
                { color: colors.text, borderColor: colors.line, backgroundColor: colors.bg },
              ]}
            />
            <TextInput
              value={keys.ollama}
              onChangeText={(value) => patchKey('ollama', value)}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              placeholder="Ollama Cloud key (optional)"
              placeholderTextColor={colors.muted}
              style={[
                styles.input,
                styles.keyInput,
                { color: colors.text, borderColor: colors.line, backgroundColor: colors.bg },
              ]}
            />
            <Button
              label="Save free AI keys & test"
              onPress={saveAndTestPhone}
              loading={busy}
              style={{ marginTop: 10 }}
            />
            <Text style={[styles.hint, { color: colors.muted }]}>
              One key is enough. Free keys: console.groq.com/keys, aistudio.google.com/app/apikey,
              openrouter.ai/keys. Keys are stored only on this phone and sent directly to the
              provider over HTTPS.
            </Text>
          </>
        ) : (
          <>
            <Text style={[styles.label, { color: colors.muted }]}>SmartDo server URL</Text>
            <TextInput
              value={url}
              onChangeText={setUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              placeholder="http://192.168.137.1:8000"
              placeholderTextColor={colors.muted}
              style={[
                styles.input,
                { color: colors.text, borderColor: colors.line, backgroundColor: colors.bg },
              ]}
            />
            <Button
              label="Save & test connection"
              onPress={saveAndTestServer}
              loading={busy}
              style={{ marginTop: 10 }}
            />
            <Text style={[styles.hint, { color: colors.muted }]}>
              Only needed if you run the backend yourself. On the same Wi-Fi, use this
              computer&apos;s LAN IP and port 8000.
            </Text>
          </>
        )}
      </Card>

      {status && !phoneMode ? (
        <Card style={{ marginTop: 12 }}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>AI providers</Text>
          {status.providers.map((provider) => (
            <View key={provider.name} style={styles.provider}>
              <Dot
                state={
                  !provider.configured
                    ? 'idle'
                    : provider.paused.length || provider.last_error
                      ? 'warn'
                      : 'ok'
                }
              />
              <Text style={[styles.providerName, { color: colors.text }]}>
                {provider.name}
              </Text>
              <Text style={[styles.providerMeta, { color: colors.muted }]}>
                {!provider.configured
                  ? 'no key'
                  : `${provider.used_today}/${provider.daily_cap} today`}
              </Text>
            </View>
          ))}
        </Card>
      ) : null}

      <SectionTitle>Reminders & alarms</SectionTitle>
      <Card>
        <View style={styles.row}>
          <Dot state={notifGranted === null ? 'idle' : notifGranted ? 'ok' : 'bad'} />
          <Text style={[styles.rowText, { color: colors.muted }]}>
            {notifGranted === null
              ? 'Checking notification permission…'
              : notifGranted
                ? 'Notifications allowed'
                : 'Notifications blocked — alarms cannot ring'}
          </Text>
        </View>
        {Platform.OS === 'android' ? (
          <View style={styles.row}>
            <Dot
              state={
                alarmImportance === null
                  ? 'warn'
                  : alarmImportance >= Notifications.AndroidImportance.HIGH
                    ? 'ok'
                    : 'warn'
              }
            />
            <Text style={[styles.rowText, { color: colors.muted }]}>
              {alarmImportance === null
                ? 'Alarm channel not created yet — tap Enable notifications'
                : alarmImportance >= Notifications.AndroidImportance.MAX
                  ? 'Alarm channel: MAX importance (loud + vibration)'
                  : alarmImportance >= Notifications.AndroidImportance.HIGH
                    ? 'Alarm channel: HIGH importance'
                    : 'Alarm channel importance is low — open notification settings and raise it'}
            </Text>
          </View>
        ) : null}
        <Text style={[styles.body, { color: colors.text }]}>
          Due-time alarms use a high-priority Android channel with sound and vibration. Advance reminders use a normal reminder channel.
        </Text>
        <Button label="Enable notifications" onPress={askNotifications} style={{ marginTop: 10 }} />
        <Button label="Send 10s test alarm" onPress={sendTest} variant="secondary" style={{ marginTop: 8 }} />
        <Button label="Open notification settings" onPress={() => void openNotificationSettings()} variant="ghost" style={{ marginTop: 4 }} />
        {Platform.OS === 'android' ? (
          <Button label="Open alarm/exact alarm settings" onPress={() => void openAlarmSettings()} variant="ghost" />
        ) : null}
        <Text style={[styles.label, { color: colors.muted }]}>Remind me before</Text>
        <View style={styles.chips}>
          {REMIND_OPTIONS.map((minutes) => (
            <Chip
              key={minutes}
              label={minutes === 0 ? 'At due time' : `${minutes} min`}
              active={settings.remindBeforeMinutes === minutes}
              onPress={() => void updateSettings({ remindBeforeMinutes: minutes })}
            />
          ))}
        </View>
        <Text style={[styles.hint, { color: colors.muted }]}>
          Changing this reschedules pending task reminders. A due-time alarm is always scheduled. On Vivo/MIUI devices, also allow background activity and disable battery restrictions for reliable alarms.
        </Text>
      </Card>

      <SectionTitle>Data</SectionTitle>
      <Card>
        <Text style={[styles.body, { color: colors.text }]}>
          Tasks live in SQLite on this phone. The server is used only for AI text parsing.
        </Text>
        <Button
          label="Delete all local data"
          onPress={confirmClear}
          variant="danger"
          style={{ marginTop: 10 }}
        />
      </Card>

      {message ? (
        <Text style={[styles.message, { color: colors.muted }]}>{message}</Text>
      ) : null}

      <Text style={[styles.about, { color: colors.muted }]}>
        SmartDo Native {APP_VERSION} · React Native + Expo · SQLite + local notifications
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 34 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  rowText: { fontSize: 13, flex: 1 },
  label: { fontSize: 12, fontWeight: '700', marginTop: 12, marginBottom: 6, textTransform: 'uppercase' },
  input: { borderWidth: 1, borderRadius: 11, paddingHorizontal: 11, paddingVertical: 10, fontSize: 14 },
  keyInput: { marginBottom: 8 },
  hint: { fontSize: 12, lineHeight: 17, marginTop: 8 },
  body: { fontSize: 14, lineHeight: 20 },
  cardTitle: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  provider: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  providerName: { fontSize: 14, fontWeight: '600', flex: 1, textTransform: 'capitalize' },
  providerMeta: { fontSize: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 8 },
  message: { fontSize: 13, lineHeight: 19, marginTop: 14 },
  about: { fontSize: 11.5, textAlign: 'center', marginTop: 26 },
});
