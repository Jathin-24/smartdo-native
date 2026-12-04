import { useColorScheme } from 'react-native';

export const palette = {
  light: {
    bg: '#f6f7fb',
    card: '#ffffff',
    cardAlt: '#f1f3f9',
    text: '#1b1f2a',
    muted: '#6b7280',
    line: '#e5e7eb',
    accent: '#4f46e5',
    onAccent: '#ffffff',
    ok: '#16a34a',
    warn: '#d97706',
    bad: '#dc2626',
    shadow: 'rgba(20, 24, 40, 0.10)',
  },
  dark: {
    bg: '#0f1117',
    card: '#181b24',
    cardAlt: '#202432',
    text: '#e8eaf0',
    muted: '#9aa3b2',
    line: '#2a2f3c',
    accent: '#818cf8',
    onAccent: '#0f1117',
    ok: '#4ade80',
    warn: '#fbbf24',
    bad: '#f87171',
    shadow: 'rgba(0, 0, 0, 0.35)',
  },
} as const;

export type Palette = { [K in keyof typeof palette.light]: string };

export function useTheme(): { colors: Palette; isDark: boolean } {
  const isDark = useColorScheme() === 'dark';
  return { colors: isDark ? palette.dark : palette.light, isDark };
}
