// US-PRIV-06: the kinds of privacy request, in plain words, for members and staff.
export type RequestKind =
  | 'access' | 'correction' | 'deletion' | 'objection' | 'restriction'
  | 'portability' | 'consent' | 'nominee' | 'complaint' | 'other';

export const KINDS: { key: RequestKind; label: string; hint: string }[] = [
  { key: 'access', label: 'See my data', hint: 'What you hold about me and how you use it.' },
  { key: 'correction', label: 'Correct something', hint: 'Something about me is wrong or out of date.' },
  { key: 'deletion', label: 'Delete something', hint: 'Delete part of my data, or help deleting my account.' },
  { key: 'objection', label: 'Stop a use', hint: 'Stop using my data for something.' },
  { key: 'restriction', label: 'Pause a use', hint: 'Hold my data without using it while a question is sorted out.' },
  { key: 'portability', label: 'Move my data', hint: 'Get my data in a form I can take elsewhere.' },
  { key: 'consent', label: 'Consent question', hint: 'About something I agreed to, or want to withdraw.' },
  { key: 'nominee', label: 'Name a nominee', hint: 'Someone to act for me if I die or cannot act.' },
  { key: 'complaint', label: 'Complaint', hint: 'I am unhappy with how my data was handled.' },
  { key: 'other', label: 'Something else', hint: 'Any other question about my data.' },
];
export const kindLabel = (k: string) => KINDS.find((x) => x.key === k)?.label ?? k;

export const STATUS: Record<string, string> = {
  open: 'Received',
  in_progress: 'Being handled',
  done: 'Complete',
  refused: 'Answered',
};
