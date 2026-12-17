// US-PRIV-01: the Privacy notice and Terms shown in the app.
// These versions must match app_settings.policy_versions on the server (migration 0015).
// When the text changes in a way members should know about, raise the version here AND on the
// server: everyone is then asked to read and accept again.
// Drafts for review by a lawyer before public launch.

export const TERMS_VERSION = '1.0';
export const PRIVACY_VERSION = '1.3';
export const LEGAL_UPDATED = '17 December 2026';
export const PRIVACY_EMAIL = 'hello@unmutemotions.com';

export type LegalDoc = 'privacy' | 'terms';
export type Section = { heading: string; body: string[] };

export const PRIVACY_SUMMARY = [
  'We collect only what UNMUTE needs to work and to keep members safe.',
  'Dating, CARE and mood check-ins are sensitive. They stay off until you turn them on, and you can turn them off at any time.',
  'We never sell your data and there are no ads or trackers in UNMUTE.',
  'You can download everything we hold about you, or delete your account, from Settings → Privacy.',
];

export const PRIVACY: Section[] = [
  {
    heading: 'Who we are',
    body: [
      'UNMUTE is a community, friendship, dating and support app for adults aged 30 and above in India who are separating or divorced.',
      'UNMUTE is currently run by its founder in India while the company is being registered. When it is registered, this notice will name the company. We decide why and how your data is used, so under the law we are the "data fiduciary" (India) and "controller" (EU).',
      `Questions, requests and complaints about your data: ${PRIVACY_EMAIL}. This address also reaches the person handling grievances.`,
    ],
  },
  {
    heading: 'What we collect',
    body: [
      'Account: your email address, and your password if you set one (stored only as a secure hash by our sign-in provider).',
      'Profile: display name, date of birth (to check you are 30+; members only see an age range if you choose), gender, city, bio, interests, photo, and the stage you are at (for example separating or divorced).',
      'What you choose to use: which parts of UNMUTE are on and the history of those choices; your posts, replies, reactions and messages; groups you join; friend requests; dating likes, matches and preferences; CARE enquiries, plans and mood check-ins.',
      'Safety: reports you make or that are made about you, blocks, appeals, support requests and moderation decisions.',
      'Device: a notification token if you allow notifications, when you were last active, and crash reports (with email addresses and long numbers removed).',
      'Notifications inside the app say who did what (for example "New message from Asha") but never copy what was written. They are deleted if that person deletes their account.',
    ],
  },
  {
    heading: 'Sensitive information',
    body: [
      'Some of this can reveal your relationship status, sex life or sexual orientation (dating) and your health or wellbeing (CARE and mood check-ins).',
      'We use it only for the feature you turned on, and only with your explicit consent, which you give when you switch that part on. Switching it off stops new use; deleting your account removes it.',
    ],
  },
  {
    heading: 'Why we use it, and on what basis',
    body: [
      'To run your account and the features you use (needed to provide the service you asked for).',
      'Dating, CARE and mood check-ins: your consent, which you can withdraw at any time.',
      'To keep members safe: moderating content, handling reports, preventing fake or underage accounts and abuse (our legitimate interest in a safe community, and legal duties).',
      'To fix problems: crash reports and basic counts on the staff dashboard (legitimate interest). We do not build advertising profiles.',
      'We never sell your data and there are no ads, analytics trackers or social media pixels in UNMUTE.',
    ],
  },
  {
    heading: 'Who can see what',
    body: [
      'Other members see only what you choose to show: your display name and bio, your photo (to all members or only your connections, your choice), and your age range and city if you turn them on. Your email, date of birth and legal name are never shown.',
      'A small team of UNMUTE staff and moderators can see what is needed to review reports and keep the community safe. Their actions are logged.',
    ],
  },
  {
    heading: 'Companies that help us',
    body: [
      'Supabase: stores the database, photos and sign-in. Servers in Mumbai, India.',
      'Resend: sends sign-in codes and account emails. Email is sent from servers in Tokyo, Japan; Resend is a US company.',
      'Expo, Apple and Google: deliver notifications to your phone, if you allow them. They are based in the US. Phone notifications never include names or what anyone wrote, only a line such as "You have a new message", so these companies (and anyone who glances at your lock screen) see nothing private. You can turn them off in Settings.',
      'These companies may only use your data to provide their service to us. Where data leaves India or the EU, we rely on their contract terms (including standard contractual clauses for EU data).',
      'We may share data if the law requires it, for example a valid order from a court or the police, or to protect someone from serious harm.',
    ],
  },
  {
    heading: 'How long we keep it',
    body: [
      'What you create and control (your profile, photos, posts, chats, CARE plans and consents) stays while your account is open. You can delete any of it, or your whole account, at any time.',
      'Everything else is deleted automatically, every day, once it is no longer needed:',
      '• Notifications: 90 days after you read them, or 180 days if unread.',
      '• Notification tokens for a phone you no longer use: 180 days.',
      '• Crash reports: 30 days.',
      '• Mood check-ins: 1 year.',
      '• Closed support requests: 1 year. Appeals: 1 year after the decision.',
      '• Reports: once closed, the details and any copied message are removed after 180 days, and the report itself after 2 years.',
      '• Closed CARE enquiries, and records of staff actions and account deletions: 2 years.',
      '• Privacy requests: 2 years after we answer them, to show how we handled them. This record (your email and what you asked) stays even if you delete your account.',
      'Open reports, appeals and support requests are kept until they are dealt with.',
      'When you delete your account, everything linked to you, photos included, is deleted from our live systems straight away. Our hosting provider’s backups expire on their own schedule.',
    ],
  },
  {
    heading: 'Your rights',
    body: [
      'See and download your data: Settings → Privacy → Download my data.',
      'Correct it: Settings → Edit profile, or write to us.',
      'Delete it: Settings → Privacy → Delete my account.',
      'Withdraw consent: turn Community, Friendship, Dating or CARE off at any time. This does not affect what happened before.',
      'Object to or limit how we use your data, move it to another service, name someone to act for you if you cannot (for example in case of death or incapacity), or complain: use Settings → Privacy → My privacy requests, or write to us. You can follow each request and read our reply there.',
      'We reply within 30 days. If you are not happy with our answer, you can complain to the Data Protection Board of India, or, if you live in the EU, your local data protection authority.',
    ],
  },
  {
    heading: 'Security',
    body: [
      'Data is encrypted in transit. On phones your sign-in is kept in the phone’s secure storage. Database rules let each person reach only what they are allowed to.',
      'If a breach puts your data at risk, we will tell you and the authorities as the law requires.',
    ],
  },
  {
    heading: 'Age, cookies and changes',
    body: [
      'UNMUTE is only for adults aged 30 and above. We do not knowingly collect data from anyone younger.',
      'UNMUTE uses no advertising or tracking cookies. On the web, your browser keeps only what is needed to keep you signed in.',
      'If we change this notice in a way that matters, we will show you the new version and ask you to accept it before you continue.',
    ],
  },
];

export const TERMS: Section[] = [
  {
    heading: 'Who can join',
    body: [
      'You must be 30 or older and use your own, real details. One account per person.',
      'Dating is only for members who are legally separated, divorced, or whose divorce proceedings are underway.',
    ],
  },
  {
    heading: 'How we expect members to behave',
    body: [
      'Be kind and respectful. No harassment, hate, threats, sexual content sent without consent, or sharing someone else’s private details or photos.',
      'No scams, spam, selling, or asking anyone for money, OTPs or ID documents.',
      'Do not pretend to be someone else, and do not use UNMUTE if you are married and not separated.',
      'What happens in a group stays in the group. Do not share other members’ posts outside UNMUTE.',
    ],
  },
  {
    heading: 'Your content',
    body: [
      'You own what you post. You let UNMUTE show it to the members you shared it with, for as long as it is on UNMUTE.',
      'You are responsible for what you post. Do not post anything you do not have the right to share.',
    ],
  },
  {
    heading: 'Safety and moderation',
    body: [
      'We may review reported content, remove posts, and restrict or suspend accounts that break these terms. You can appeal a decision from the app.',
      'UNMUTE is not an emergency service. If you or someone else is in danger, call 112. CARE articles and guides are general information, not legal, medical or therapy advice; for advice about your situation, talk to a qualified professional.',
      'Take care when meeting anyone in person. Meet in a public place and tell someone you trust where you are.',
    ],
  },
  {
    heading: 'Your account',
    body: [
      'You can pause or delete your account at any time from Settings.',
      'UNMUTE is at an early stage. We work hard to keep it running and safe, but we cannot promise it will always be available or free of errors. We may change or stop features, and will tell you about important changes.',
    ],
  },
  {
    heading: 'Legal',
    body: [
      'To the extent the law allows, UNMUTE is not responsible for what members say or do, on or off the app. Nothing in these terms limits rights you have under consumer law.',
      'These terms are governed by the laws of India.',
      `Questions: ${PRIVACY_EMAIL}.`,
    ],
  },
];

// Set when someone ticks "I accept" while creating an account, so the acceptance can be
// recorded as soon as their account exists (after the emailed code).
let pendingAcceptance = false;
export function markAccepted() {
  pendingAcceptance = true;
}
export function takePendingAcceptance() {
  const had = pendingAcceptance;
  pendingAcceptance = false;
  return had;
}
