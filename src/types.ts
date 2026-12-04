export type Priority = 'low' | 'normal' | 'high' | 'urgent';
export type Recurrence = 'none' | 'daily' | 'weekly' | 'monthly';
export type TaskKind = 'task' | 'note';
export type TaskStatus = 'pending' | 'done';

export interface Task {
  id: number;
  title: string;
  notes: string;
  kind: TaskKind;
  priority: Priority;
  dueAt: string | null;
  recurrence: Recurrence;
  tags: string[];
  status: TaskStatus;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  source: string;
  notificationIds: string[];
}

export interface NewTask {
  title: string;
  notes?: string;
  kind?: TaskKind;
  priority?: Priority;
  dueAt?: string | null;
  recurrence?: Recurrence;
  tags?: string[];
  source?: string;
}

export type TaskPatch = Partial<Omit<NewTask, 'source'>> & {
  status?: TaskStatus;
  completedAt?: string | null;
};

export interface DraftTask {
  title: string;
  notes: string;
  kind: TaskKind;
  priority: Priority;
  dueAt: string | null;
  recurrence: Recurrence;
  tags: string[];
  warnings: string[];
}

export interface ParseResult {
  items: DraftTask[];
  source: 'ai' | 'cache' | 'rules' | 'rules-fallback' | 'offline';
  provider: string | null;
  model: string | null;
  warnings: string[];
}

export interface Stats {
  today: number;
  overdue: number;
  open: number;
  doneLast7Days: number;
  streak: number;
  bestStreak: number;
}

export interface StreakDay {
  key: string;
  label: string;
  count: number;
}

export interface StreakInfo {
  current: number;
  best: number;
  days: StreakDay[];
}

export type ViewKey = 'today' | 'upcoming' | 'overdue' | 'nodate' | 'notes' | 'done';

/** "server" uses a SmartDo backend; "phone" calls free providers directly. */
export type AiMode = 'server' | 'phone';

export interface ProviderStatus {
  name: string;
  priority: number;
  configured: boolean;
  models: string[];
  used_today: number;
  daily_cap: number;
  paused: Array<{ scope: string; seconds: number; reason: string }>;
  last_error: string;
}

export interface SystemStatus {
  llm_mode: string;
  timezone: string;
  providers: ProviderStatus[];
  any_provider_configured: boolean;
  web_push: boolean;
  server_time: string;
}

export interface AppSettings {
  aiMode: AiMode;
  serverUrl: string;
  groqApiKey: string;
  geminiApiKey: string;
  openrouterApiKey: string;
  ollamaApiKey: string;
  remindBeforeMinutes: number;
  notificationsEnabled: boolean;
}
