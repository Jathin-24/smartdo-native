import { DEFAULT_SERVER_URL, REQUEST_TIMEOUT_MS } from '../config.ts';
import type { DraftTask, ParseResult, SystemStatus } from '../types.ts';

export class ApiError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_SERVER_URL;
  const withScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed)
    ? trimmed
    : `http://${trimmed}`;
  return withScheme.replace(/\/+$/, '');
}

const PRIORITIES = new Set(['low', 'normal', 'high', 'urgent']);
const RECURRENCES = new Set(['none', 'daily', 'weekly', 'monthly']);
const KINDS = new Set(['task', 'note']);
const SOURCES = new Set(['ai', 'cache', 'rules', 'rules-fallback', 'offline']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function asStringArray(value: unknown, limit = Infinity, maxLen = Infinity): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    let v = item;
    if (maxLen !== Infinity) v = v.slice(0, maxLen);
    out.push(v);
    if (out.length >= limit) break;
  }
  return out;
}

function cleanTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const tag = item.trim().toLowerCase().replace(/^#+/, '').slice(0, 30);
    if (tag && !out.includes(tag)) out.push(tag);
    if (out.length >= 5) break;
  }
  return out;
}

function mapDraftTask(value: unknown): DraftTask {
  if (!isRecord(value)) throw new ApiError('Unexpected response from server');
  const title = asString(value.title).trim();
  if (!title) throw new ApiError('Unexpected response from server');

  const kindRaw = asString(value.kind, 'task').trim().toLowerCase();
  const priorityRaw = asString(value.priority, 'normal').trim().toLowerCase();
  const recurrenceRaw = asString(value.recurrence, 'none').trim().toLowerCase();

  return {
    title,
    notes: asString(value.notes),
    kind: KINDS.has(kindRaw) ? (kindRaw as DraftTask['kind']) : 'task',
    priority: PRIORITIES.has(priorityRaw)
      ? (priorityRaw as DraftTask['priority'])
      : 'normal',
    dueAt: asNullableString(value.due_at ?? value.dueAt),
    recurrence: RECURRENCES.has(recurrenceRaw)
      ? (recurrenceRaw as DraftTask['recurrence'])
      : 'none',
    tags: cleanTags(value.tags),
    warnings: asStringArray(value.warnings),
  };
}

function extractItems(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  if (!isRecord(data)) throw new ApiError('Unexpected response from server');

  if (Array.isArray(data.items)) return data.items;
  if (Array.isArray(data.tasks)) return data.tasks;
  if (Array.isArray(data.todos)) return data.todos;
  if (Array.isArray(data.results)) return data.results;
  if (typeof data.title === 'string') return [data];
  throw new ApiError('Unexpected response from server');
}

export function mapParseResponse(
  data: unknown,
  fallbackSource: ParseResult['source'] = 'offline',
): ParseResult {
  if (data === null || data === undefined) {
    throw new ApiError('Unexpected response from server');
  }
  const itemsRaw = extractItems(data);
  const items = itemsRaw.map(mapDraftTask);

  const obj = isRecord(data) ? data : {};
  const sourceRaw = asString(obj.source, fallbackSource).trim().toLowerCase();
  const source = SOURCES.has(sourceRaw)
    ? (sourceRaw as ParseResult['source'])
    : fallbackSource;

  return {
    items,
    source,
    provider: asNullableString(obj.provider),
    model: asNullableString(obj.model),
    warnings: asStringArray(obj.warnings),
  };
}

async function readErrorMessage(response: Response): Promise<string> {
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      const data: unknown = await response.json();
      if (isRecord(data) && typeof data.detail === 'string' && data.detail.trim()) {
        return data.detail;
      }
      if (isRecord(data) && typeof data.message === 'string' && data.message.trim()) {
        return data.message;
      }
    } catch {
      // fall through
    }
  }
  try {
    const text = await response.text();
    if (text.trim()) return text.trim().slice(0, 200);
  } catch {
    // fall through
  }
  return `Request failed (${response.status})`;
}

export class SmartDoApi {
  baseUrl: string;
  timeoutMs: number;

  constructor(baseUrl: string = DEFAULT_SERVER_URL, timeoutMs: number = REQUEST_TIMEOUT_MS) {
    this.baseUrl = normalizeBaseUrl(baseUrl);
    this.timeoutMs = timeoutMs;
  }

  setBaseUrl(url: string): void {
    this.baseUrl = normalizeBaseUrl(url);
  }

  private async request<T>(
    path: string,
    init: RequestInit = {},
    timezone?: string,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(timezone ? { 'X-Timezone': timezone } : {}),
    };
    const initHeaders = init.headers;
    if (initHeaders && typeof initHeaders === 'object' && !Array.isArray(initHeaders)) {
      for (const [k, v] of Object.entries(initHeaders as Record<string, unknown>)) {
        if (typeof v === 'string') headers[k] = v;
      }
    }

    try {
      const response = await fetch(url, {
        ...init,
        headers,
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new ApiError(await readErrorMessage(response), response.status);
      }
      if (response.status === 204) return undefined as T;
      return (await response.json()) as T;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ApiError(`Request timed out contacting ${this.baseUrl}`);
      }
      throw new ApiError(`Could not reach SmartDo server at ${this.baseUrl}`);
    } finally {
      clearTimeout(timeout);
    }
  }

  async ping(): Promise<boolean> {
    try {
      await this.request<SystemStatus>('/api/system/status');
      return true;
    } catch {
      return false;
    }
  }

  async status(): Promise<SystemStatus> {
    return this.request<SystemStatus>('/api/system/status');
  }

  async parse(text: string, timezone?: string): Promise<ParseResult> {
    const data = await this.request<unknown>(
      '/api/ai/parse',
      {
        method: 'POST',
        body: JSON.stringify({ text, tz: timezone }),
      },
      timezone,
    );
    return mapParseResponse(data);
  }

  async testProvider(
    name: string,
  ): Promise<{ ok: boolean; model?: string; seconds?: number; error?: string }> {
    return this.request<{ ok: boolean; model?: string; seconds?: number; error?: string }>(
      '/api/system/test-provider',
      {
        method: 'POST',
        body: JSON.stringify({ provider: name }),
      },
    );
  }
}
