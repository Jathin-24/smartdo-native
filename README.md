# SmartDo Native

A **fully native** Android app for SmartDo, built with **React Native + Expo (SDK 58, RN 0.88.1, TypeScript)**. It is not a PWA or a WebView wrapper.

**Download:** [latest APK release](https://github.com/Jathin-24/smartdo-native/releases/latest) (debug-signed, sideload only).

Tasks live on the phone in **SQLite**; reminders are **native local notifications** scheduled with `expo-notifications`. AI parsing can either call **free provider APIs directly from the phone** (no laptop or server) or use the optional self-hosted FastAPI backend. If AI is unavailable, capture falls back to the offline rule parser, so tasks and reminders keep working.

## Features

- **Today** dashboard: quick add, due today, overdue, stats, streak strip, pull-to-refresh.
- **Streak manager**: current streak, best streak and the last 7 days of completions, computed from completed tasks.
- **Tasks** views: Upcoming, Overdue, No date, Notes, Done, plus search over title/notes/tags.
- **Capture**: type or paste messy text (messages, emails, bullets). AI parses it into tasks; review and edit each draft before saving, or save in one tap.
- **Alarms + reminders**: a high-priority Android **alarm** channel fires at the due time with sound and vibration, plus an optional "remind me before" notification (0/5/10/15/30/60 min). Due-time alarms have **Mark done** and **Snooze 10m** action buttons. Reminders survive app restarts and fire while the app is closed.
- **Better date picker**: calendar month navigation, day grid, 5-minute time chips, and quick picks (in 1 hour, tomorrow 9am, next week).
- **Snooze** 10 minutes from any task card or straight from the alarm notification.
- **Recurrence**: daily / weekly / monthly. Completing a task creates its next occurrence automatically.
- **No-laptop AI**: paste free Groq/Gemini/OpenRouter/Ollama keys once; the phone calls the provider directly. No server or PC needs to be on.
- **Offline-first**: SQLite storage, offline parser, local notifications. Only AI parsing needs internet.
- **Theme + accessibility**: dark mode, safe-area support, accessible controls, no external UI kit.

## Requirements

- Node.js 20+ (tested on 24) and npm
- Java 17 (for the Android Gradle build)
- Android SDK with platform/build-tools installed, `ANDROID_HOME` set
- A phone or emulator for running the app
- Optional: the SmartDo backend for AI parsing

## 1. Free AI without a laptop (recommended)

Open **Settings > AI engine**, choose **Phone · free keys**, paste one or more free keys, then tap **Save free AI keys & test**.

| Provider | Free key page | Notes |
| --- | --- | --- |
| Groq | <https://console.groq.com/keys> | Fastest; tried first |
| Google Gemini | <https://aistudio.google.com/app/apikey> | Good fallback |
| OpenRouter | <https://openrouter.ai/keys> | Use a `:free` model |
| Ollama Cloud | <https://ollama.com/settings/keys> | Optional |

Only one key is required. The app tries providers in the order above, then falls back to the offline parser. Keys are stored in the app's private storage on the phone and sent only to the provider over HTTPS. They are not sent to any SmartDo server.

For convenient one-time setup over USB, keys can be imported with a deep link (the command reads `.env`; keys are not printed):

```powershell
$envMap = @{}
Get-Content ..\smartdo\.env | ForEach-Object {
  if ($_ -match '^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$') { $envMap[$matches[1]] = $matches[2].Trim('"', "'") }
}
$url = "smartdo://ai/import?groq=$([uri]::EscapeDataString($envMap['GROQ_API_KEY']))" +
       "&gemini=$([uri]::EscapeDataString($envMap['GEMINI_API_KEY']))" +
       "&openrouter=$([uri]::EscapeDataString($envMap['OPENROUTER_API_KEY']))" +
       "&ollama=$([uri]::EscapeDataString($envMap['OLLAMA_API_KEY']))"
adb shell am start -a android.intent.action.VIEW -d $url
```

## 2. Run the backend (optional, for server AI)

The backend is in the sibling `smartdo` folder:

```powershell
cd ..\smartdo
python run.py
```

It listens on `0.0.0.0:8000` (see `.env`), so the phone can reach it at `http://<this-computer-LAN-IP>:8000`. Find the IP with `ipconfig` and make sure Windows Firewall allows inbound TCP 8000 on the private network.

If the phone is connected to this PC's **Mobile Hotspot**, the PC address is normally `192.168.137.1`; check it with `ipconfig` under the hotspot adapter. On the current setup, the app default is `http://192.168.137.1:8000`.

Check it from the phone's browser: `http://192.168.137.1:8000/api/system/status`.

> Security: the backend has **no authentication**. Exposing `HOST=0.0.0.0` is only suitable on a trusted home/LAN network. Do not port-forward it to the internet.

## 3. Run in development

```powershell
cd smartdo-native
npm install
npm start
```

- Press `a` to open on a connected Android device/emulator.
- With the generated native project launcher: `npm run android` (builds and installs a dev build).
- The app defaults to `http://192.168.137.1:8000`. Change it any time in **Settings > SmartDo server URL > Save & test connection**.
- To use USB instead of Wi-Fi: `adb reverse tcp:8000 tcp:8000` and set the URL to `http://127.0.0.1:8000`.

## 4. Build a standalone APK

```powershell
npm run build:apk
```

This runs `expo prebuild` if needed, then Gradle `assembleRelease`, and copies the result to `dist\SmartDo-release.apk`. Install it with:

```powershell
adb install -r dist\SmartDo-release.apk
```

The default build targets `arm64-v8a` (all modern phones) to keep builds fast. Include other ABIs with `-Architectures "arm64-v8a,armeabi-v7a,x86_64"`.

For a debug APK:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-apk.ps1 -Variant debug
```

The release APK is signed with the generated debug keystore so it installs directly. For Play Store distribution, configure a real signing key in `android/app/build.gradle` or use EAS Build.

## 5. Verify

```powershell
npm run typecheck
npm test
npm run bundle:android
```

- `typecheck` — strict TypeScript, no emit.
- `test` — 55 pure-logic tests (`node:test`): parser, direct-AI mapping, key import, API mapping/URL normalization, task views/stats/streak/recurrence/reminder plan.
- `bundle:android` — production Metro bundle for Android.

## Project layout

```
App.tsx                      app shell, header, tabs, notification/deep-link handling
src/
  ai/direct.ts               on-phone free AI providers, prompt, JSON mapping
  ai/importKeys.ts           one-time smartdo://ai/import key setup link
  api/client.ts              FastAPI client: /api/ai/parse, /api/system/status
  components/                UI primitives, task card, edit modal, date/time field
  core/datetime.ts           local/UTC date helpers, recurrence math
  core/parser.ts             offline natural-language parser
  core/taskLogic.ts          pure views, sorting, stats, streak, recurrence, reminder plan
  notifications/reminders.ts expo-notifications channel, permissions, scheduling
  screens/                   Today, Tasks, Capture, Settings
  state/TaskProvider.tsx     app state, actions, offline AI fallback
  storage/db.ts              expo-sqlite task store
  storage/settings.ts        AsyncStorage settings
  config.ts                  server URL, timeout, version, timezone
  theme.ts                   light/dark palette
tests/                       node:test suites
scripts/build-apk.ps1        local Android build
```

## How it behaves

- **Capture** in phone mode tries free provider APIs directly (Groq → Gemini → OpenRouter → Ollama) within a 45 s budget. In server mode it calls `POST /api/ai/parse`. On any failure it runs the local rule parser and labels the result as offline. Drafts are editable before saving.
- **Saving** writes to SQLite and schedules local notifications. Notification scheduling is best-effort and never blocks saving.
- **Completing** a recurring task closes it, then inserts the next occurrence with the same fields and a new due date.
- **Deleting all data** in Settings removes local tasks and cancels their scheduled notifications. The server is never modified.
- **Notifications**: two Android channels — `alarms` (max importance, ALARM audio usage, sound + vibration) for due times and `reminders` (high importance) for advance warnings. Android 13+ asks for notification permission; Android 12+ may also need the "Alarms & reminders" special permission. Use **Settings > Reminders & alarms > Send 10s test alarm** and the settings shortcuts to verify. On Vivo/MIUI, allow background activity and remove battery restrictions for reliable delivery.

## Configuration

| Setting | Default | Where |
| --- | --- | --- |
| AI engine | Phone · free keys | Settings; switch to the SmartDo server only if you run the backend |
| Phone AI keys | empty | Settings; stored only on the phone |
| Server URL | `http://192.168.137.1:8000` | `src/config.ts`, editable in Settings |
| Request timeout | 45 s | `src/config.ts` |
| Remind before | 10 min | Settings; applies to newly added/edited tasks |
| Android package | `com.smartdo.mobile` | `app.json` |
| Cleartext HTTP | enabled | `expo-build-properties` in `app.json` |

Cleartext HTTP is enabled so the app can reach a LAN backend over plain `http://`. If you put the backend behind HTTPS, remove `usesCleartextTraffic` from `app.json` and re-run prebuild.
