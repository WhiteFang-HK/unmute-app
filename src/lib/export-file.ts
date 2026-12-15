// US-PRIV-02: save "Download my data" as a real .json file.
// Web: the browser downloads it. Phones: written to the app's cache, then the share sheet
// lets the member save it to Files / Drive or send it on.
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { supabase } from './supabase';

type Photo = { path: string; uploaded_at: string; download_link?: string };

export function exportFileName(d = new Date()) {
  return `unmute-my-data-${d.toISOString().slice(0, 10)}.json`;
}

/** Fetches everything, adds 24-hour download links for the member's own photos, saves the file. */
export async function downloadMyData(): Promise<'saved' | 'shared'> {
  const { data, error } = await supabase.rpc('export_my_data');
  if (error) throw error;
  const out = data as { photos?: Photo[]; about_this_file?: Record<string, unknown> };
  for (const p of out.photos ?? []) {
    const { data: link } = await supabase.storage.from('avatars').createSignedUrl(p.path, 24 * 60 * 60);
    if (link?.signedUrl) p.download_link = link.signedUrl;
  }
  if (out.photos?.length && out.about_this_file) out.about_this_file.photo_links = 'Photo download links work for 24 hours.';
  const text = JSON.stringify(out, null, 2);
  const name = exportFileName();

  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return 'saved';
  }

  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(text);
  if (!(await Sharing.isAvailableAsync())) throw new Error('SHARE_UNAVAILABLE');
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Save my UNMUTE data' });
  return 'shared';
}
