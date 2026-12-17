import 'expo-sqlite/localStorage/install';

import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config';
import { secureSessionStorage } from './secure-session';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL || SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || SUPABASE_PUBLISHABLE_KEY;

export const isConfigured = Boolean(url && key);

// Placeholders keep the app from crashing before .env.local is filled in;
// the app shows a "finish setup" screen in that case.
export const supabase = createClient(url ?? 'https://example.supabase.co', key ?? 'missing-key', {
  auth: {
    storage: secureSessionStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Keep the sign-in fresh only while the app is open.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

// Turns database error codes into words a member can act on.
export function friendlyError(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e);
  const map: Record<string, string> = {
    NOT_ELIGIBLE: 'UNMUTE is for adults 30 and over.',
    RATE_LIMITED: "You've sent a lot of requests today. Try again tomorrow, or write to hello@unmutemotions.com.",
    REASON_REQUIRED: 'Add a reason the member can read before refusing.',
    BAD_DATE: 'That date is not valid. Use a date within the last year.',
    PHOTOS_REMAIN: "We couldn't remove all your photos yet, so nothing was deleted. Please try again.",
    INVALID_DOB: 'Please check your date of birth.',
    DATING_NOT_ELIGIBLE: 'Dating opens once you are legally separated, divorced, or your divorce is underway.',
    RATE_LIMIT: "You've sent a lot of requests today. Try again tomorrow.",
    BLOCKED: "You can't contact this member.",
    NOT_ACTIVE: 'Your account is restricted right now.',
    POST_LIMIT: "You've posted a lot in the last hour. Take a breather and post again a little later.",
    DUPLICATE_POST: 'You already posted this. Try adding something new.',
    SLOW_DOWN: "Slow down a little. You're sending messages very fast.",
    EDIT_WINDOW_CLOSED: 'Posts can only be edited for 15 minutes after posting.',
    NOT_EDITABLE: "This post can't be edited any more.",
    SUPPORT_LIMIT: "You've sent several messages to support today. We'll reply to those first.",
    NOT_ALLOWED: "You can't do that here.",
    COMMENT_LIMIT: "You've replied a lot in the last hour. Take a short break and come back.",
    DUPLICATE_COMMENT: 'You already replied with these words.',
    ENQUIRY_LIMIT: "You've sent several enquiries today. Try again tomorrow.",
    ENQUIRY_REPEAT: 'You already contacted this professional this week. Give them a few days to reply.',
    REPORT_LIMIT: "You've sent a lot of reports today. If you're in danger, call 112.",
    LIKE_LIMIT: "That's enough for today. New suggestions tomorrow.",
    duplicate: 'That name is taken. Try another.',
  };
  if (/sending (magic link|confirmation|recovery)? ?email|Error sending/i.test(msg)) {
    return 'In this test version, codes can only be emailed to the owner\'s address. Tap "Use a password instead" below.';
  }
  if (/signups? not allowed/i.test(msg)) {
    return 'No staff account uses this email.';
  }
  if (/password should be at least|weak.?password/i.test(msg)) {
    return 'Use a longer password: at least 10 characters.';
  }
  if (/token has expired|otp.*expired|invalid.*otp/i.test(msg)) {
    return 'That code has expired or is wrong. Tap "Resend code".';
  }
  const wait = msg.match(/only request this after (\d+) seconds?/i);
  if (wait) return `For your security, please wait ${wait[1]} seconds and try again.`;
  if (/rate limit|too many requests|over_(email_send|request)_rate_limit|429/i.test(msg)) {
    return 'Too many attempts. Please wait a few minutes and try again.';
  }
  for (const k of Object.keys(map)) if (msg.includes(k)) return map[k];
  if (msg.includes('Network request failed')) return 'No connection. Check your internet and try again.';
  return msg;
}
