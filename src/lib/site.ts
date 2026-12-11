// The staff dashboard site (admin.unmutemotions.com) is built from the same code with
// EXPO_PUBLIC_ADMIN_SITE=1. There it shows only staff sign-in and the dashboard:
// no member welcome page, no sign-up, no member tabs.
export const ADMIN_SITE = process.env.EXPO_PUBLIC_ADMIN_SITE === '1';
