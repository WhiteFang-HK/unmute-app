// On the web, remember a dashboard address someone opened while signed out,
// so signing in takes them back there instead of to Home.
import { Platform } from 'react-native';

const KEY = 'unmute.returnTo';
const web = Platform.OS === 'web' && typeof window !== 'undefined';

/** Call once when the app starts. */
export function rememberDashboardVisit() {
  if (!web) return;
  const path = window.location.pathname;
  if (path.startsWith('/dashboard')) window.sessionStorage.setItem(KEY, path);
}

export function peekReturnTo(): string | null {
  return web ? window.sessionStorage.getItem(KEY) : null;
}

export function clearReturnTo() {
  if (web) window.sessionStorage.removeItem(KEY);
}
