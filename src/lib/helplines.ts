// India helplines shown in CARE (US-M14-03).
// Checked 7 Dec 2026 against official sources: ncw.gov.in (112, 181), pib.gov.in (NCW 14490 / 7827170170),
// MoHFW / pib.gov.in (Tele-MANAS 14416, 1-800-891-4416). Re-check before every release.
export type Helpline = { name: string; number: string; dial: string; who: string; note: string };

export const HELPLINES: Helpline[] = [
  { name: 'Emergency', number: '112', dial: '112', who: 'Everyone', note: 'Police, ambulance and fire. Call if you are in danger right now.' },
  { name: 'Women Helpline', number: '181', dial: '181', who: 'Women', note: '24×7. Connects to police, One Stop Centres, shelters, counselling and legal help.' },
  {
    name: 'National Commission for Women',
    number: '14490',
    dial: '14490',
    who: 'Women 18+',
    note: '24×7, free. Linked to 7827170170. Help with domestic violence and registering a complaint.',
  },
  { name: 'Tele-MANAS', number: '14416', dial: '14416', who: 'Everyone', note: 'Free 24×7 mental-health support in many Indian languages. Also 1-800-891-4416.' },
];
