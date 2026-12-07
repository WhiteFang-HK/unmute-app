// Shared choices used by onboarding, filters and preferences.
export const CITIES = ['Delhi NCR', 'Mumbai', 'Bengaluru', 'Pune', 'Hyderabad', 'Kolkata', 'Chennai', 'Online only'];

/** Age band edges in 5-year steps; null = no limit. */
export const AGE_MINS = [30, 35, 40, 45, 50, 55, 60, 65, 70];
export const AGE_MAXES = [35, 40, 45, 50, 55, 60, 65, 70];

export const INTENTS = {
  friendship_first: 'Friendship first',
  long_term: 'Long-term',
  open: 'Open to see',
} as const;
export type Intent = keyof typeof INTENTS;
