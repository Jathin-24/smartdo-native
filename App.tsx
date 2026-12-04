import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { parseAiKeyUrl } from './src/ai/importKeys';
import { Screen } from './src/components/ui';
import { useSafeArea } from './src/components/safeArea';
import { CaptureScreen } from './src/screens/CaptureScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { TasksScreen } from './src/screens/TasksScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import { TaskProvider, useTasks } from './src/state/TaskProvider';
import { useTheme } from './src/theme';

type TabKey = 'today' | 'tasks' | 'add' | 'settings';

const TABS: Array<{ key: TabKey; label: string; icon: string }> = [
  { key: 'today', label: 'Today', icon: '☀️' },
  { key: 'tasks', label: 'Tasks', icon: '🗓️' },
  { key: 'add', label: 'Add', icon: '＋' },
  { key: 'settings', label: 'Settings', icon: '⚙️' },
];

function useAiKeyImport() {
  const { updateSettings } = useTasks();

  useEffect(() => {
    let active = true;
    const handle = async (url: string | null | undefined) => {
      const patch = parseAiKeyUrl(url);
      if (!patch) return;
      await updateSettings(patch);
      if (active) {
        Alert.alert(
          'Free AI ready',
          'Your provider keys were saved on this phone. SmartDo will now use them directly without a server.',
        );
      }
    };
    Linking.getInitialURL().then(handle).catch(() => undefined);
    const subscription = Linking.addEventListener('url', ({ url }) => {
      void handle(url);
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [updateSettings]);
}

function Header() {
  const { colors } = useTheme();
  const { stats, serverOnline, loading, settings } = useTasks();

  return (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.brand, { color: colors.text }]}>SmartDo</Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>
          {stats.open} open · {stats.overdue ? `${stats.overdue} overdue` : 'on track'}
        </Text>
      </View>
      {loading ? (
        <ActivityIndicator size="small" color={colors.accent} />
      ) : (
        <View style={styles.connection}>
          <View
            style={[
              styles.connectionDot,
              {
                backgroundColor:
                  serverOnline === null
                    ? colors.muted
                    : serverOnline
                      ? colors.ok
                      : colors.warn,
              },
            ]}
          />
          <Text style={[styles.connectionText, { color: colors.muted }]}>
            {serverOnline === null
              ? 'checking'
              : serverOnline
                ? settings.aiMode === 'phone'
                  ? 'Phone AI'
                  : 'AI online'
                : 'offline'}
          </Text>
        </View>
      )}
    </View>
  );
}

function TabBar({ tab, onChange }: { tab: TabKey; onChange: (tab: TabKey) => void }) {
  const { colors } = useTheme();
  const insets = useSafeArea();
  return (
    <View
      style={[
        styles.tabBar,
        {
          backgroundColor: colors.card,
          borderTopColor: colors.line,
          paddingBottom: Math.max(insets.bottom, 8),
        },
      ]}
    >
      {TABS.map((item) => {
        const active = item.key === tab;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(item.key)}
            style={styles.tab}
          >
            <Text style={[styles.tabIcon, { opacity: active ? 1 : 0.55 }]}>{item.icon}</Text>
            <Text
              style={[
                styles.tabLabel,
                { color: active ? colors.accent : colors.muted, fontWeight: active ? '700' : '500' },
              ]}
            >
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Shell() {
  const { colors } = useTheme();
  const { error, handleNotificationResponse } = useTasks();
  const [tab, setTab] = useState<TabKey>('today');
  useAiKeyImport();

  useEffect(() => {
    const onResponse = (response: Notifications.NotificationResponse) => {
      void handleNotificationResponse(response);
      setTab('today');
    };
    const sub = Notifications.addNotificationResponseReceivedListener(onResponse);
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response) onResponse(response);
      })
      .catch(() => undefined);
    return () => sub.remove();
  }, [handleNotificationResponse]);

  return (
    <View style={[styles.app, { backgroundColor: colors.bg }]}>
      <Screen>
        <Header />
        {error ? (
          <View style={[styles.errorBar, { backgroundColor: colors.card, borderColor: colors.bad }]}>
            <Text style={{ color: colors.bad, fontSize: 12.5 }}>{error}</Text>
          </View>
        ) : null}
        <View style={styles.content}>
          {tab === 'today' ? <TodayScreen /> : null}
          {tab === 'tasks' ? <TasksScreen /> : null}
          {tab === 'add' ? <CaptureScreen onSaved={() => setTab('today')} /> : null}
          {tab === 'settings' ? <SettingsScreen /> : null}
        </View>
      </Screen>
      <TabBar tab={tab} onChange={setTab} />
      <StatusBar style="auto" />
    </View>
  );
}

export default function App() {
  return (
    <TaskProvider>
      <Shell />
    </TaskProvider>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 10,
    gap: 10,
  },
  brand: { fontSize: 27, fontWeight: '900', letterSpacing: -0.6 },
  subtitle: { fontSize: 12.5, marginTop: 1 },
  connection: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  connectionDot: { width: 8, height: 8, borderRadius: 4 },
  connectionText: { fontSize: 11.5, fontWeight: '600' },
  errorBar: { borderWidth: 1, borderRadius: 10, padding: 8, marginBottom: 8 },
  content: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 8,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabIcon: { fontSize: 19 },
  tabLabel: { fontSize: 11 },
});
