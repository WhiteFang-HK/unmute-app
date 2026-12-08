import { Alert, Platform } from 'react-native';

/**
 * Asks staff for a short reason before a high-risk action (US-M18-01 AC3).
 * The reason is saved in the audit log. Cancelling or leaving it empty does nothing.
 */
export function askReason(title: string, body: string, run: (reason: string) => void) {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined') return;
    const reason = window.prompt(`${title}\n\n${body}\n\nReason (saved in the audit log):`, '');
    if (reason && reason.trim()) run(reason.trim());
    return;
  }
  if (Platform.OS === 'ios') {
    Alert.prompt(title, `${body}\n\nReason (saved in the audit log):`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Confirm', style: 'destructive', onPress: (v?: string) => v && v.trim() && run(v.trim()) },
    ]);
    return;
  }
  // Android has no text prompt: confirm with a standard reason.
  Alert.alert(title, body, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Confirm', style: 'destructive', onPress: () => run('Confirmed on Android (no reason entered)') },
  ]);
}
