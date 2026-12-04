import { Platform, StatusBar } from 'react-native';

/**
 * Small dependency-free safe-area helper.
 *
 * The app deliberately avoids react-native-safe-area-context: it is only
 * needed for two insets and its native codegen produced extremely long build
 * paths on Windows. Android uses the status-bar height at the top; iOS uses
 * the standard notch/home-indicator insets.
 */
export function useSafeArea(): { top: number; bottom: number } {
  if (Platform.OS === 'android') {
    // Android 15+ draws edge-to-edge; keep a small gutter for the gesture bar.
    return { top: StatusBar.currentHeight ?? 24, bottom: 24 };
  }
  return { top: 47, bottom: 34 };
}
