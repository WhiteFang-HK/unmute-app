// App error reports (US-OPS-01). Sends only a short message, the screen, platform and
// app version; the database removes emails, long numbers and ids. Signed-in only.
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

let screen: string | null = null;
const recent = new Map<string, number>();

/** Called by the root layout whenever the route changes. */
export function setCurrentScreen(path: string) {
  screen = path;
}

function describe(e: unknown): { message: string; stack?: string } {
  if (e instanceof Error) return { message: `${e.name}: ${e.message}`, stack: e.stack };
  if (typeof e === 'string') return { message: e };
  try {
    return { message: JSON.stringify(e).slice(0, 300) };
  } catch {
    return { message: String(e) };
  }
}

export async function reportError(e: unknown, fatal = false) {
  try {
    const { message, stack } = describe(e);
    // The same error within a minute counts once.
    const key = `${message}|${screen}`;
    const now = Date.now();
    if ((recent.get(key) ?? 0) > now - 60_000) return;
    recent.set(key, now);
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    await supabase.rpc('log_client_error', {
      p_message: message.slice(0, 500),
      p_stack: stack?.slice(0, 2000) ?? null,
      p_screen: screen,
      p_platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web',
      p_app_version: Constants.expoConfig?.version ?? null,
      p_fatal: fatal,
    });
  } catch {
    // Reporting must never cause another error.
  }
}

let installed = false;

/** Catch errors that escape every screen: unhandled exceptions and rejected promises. */
export function installErrorHandlers() {
  if (installed) return;
  installed = true;
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined') return;
    window.addEventListener('error', (ev) => reportError(ev.error ?? ev.message, true));
    window.addEventListener('unhandledrejection', (ev) => reportError(ev.reason, false));
    return;
  }
  const g = globalThis as unknown as {
    ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void };
  };
  const prev = g.ErrorUtils?.getGlobalHandler();
  g.ErrorUtils?.setGlobalHandler((e, fatal) => {
    reportError(e, Boolean(fatal));
    prev?.(e, fatal);
  });
}
