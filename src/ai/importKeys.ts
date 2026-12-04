import type { AppSettings } from '../types.ts';

/**
 * Parse the one-time setup link used to move free provider keys onto the phone:
 *
 *   smartdo://ai/import?groq=...&gemini=...&openrouter=...&ollama=...
 *
 * This is convenient over USB (`adb shell am start -a android.intent.action.VIEW -d ...`)
 * and avoids typing long keys on a phone keyboard. The app only stores the values locally.
 */
export function parseAiKeyUrl(url: string | null | undefined): Partial<AppSettings> | null {
  if (!url) return null;
  const trimmed = url.trim();
  const match = /^smartdo:\/\/ai\/import(?:\?|$)/i.exec(trimmed);
  if (!match) return null;

  const queryStart = trimmed.indexOf('?');
  if (queryStart < 0) return null;

  const patch: Partial<AppSettings> = { aiMode: 'phone' };
  let found = false;

  for (const pair of trimmed.slice(queryStart + 1).split('&')) {
    if (!pair) continue;
    const equals = pair.indexOf('=');
    if (equals <= 0) continue;
    const rawName = pair.slice(0, equals).toLowerCase();
    const name = rawName.replace(/_api_key$/, '').replace(/^smartdo_/, '');
    let value = pair.slice(equals + 1);
    try {
      value = decodeURIComponent(value).trim();
    } catch {
      value = value.trim();
    }
    if (!value) continue;

    if (name === 'groq') {
      patch.groqApiKey = value;
      found = true;
    } else if (name === 'gemini') {
      patch.geminiApiKey = value;
      found = true;
    } else if (name === 'openrouter') {
      patch.openrouterApiKey = value;
      found = true;
    } else if (name === 'ollama') {
      patch.ollamaApiKey = value;
      found = true;
    }
  }

  return found ? patch : null;
}
