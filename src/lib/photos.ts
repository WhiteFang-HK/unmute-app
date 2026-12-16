// Profile photos (US-M03-04): private bucket, short-lived links, square 512px JPEG.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';

import { supabase } from './supabase';

const BUCKET = 'avatars';
const LINK_SECONDS = 60 * 60;

// path -> { url, expires }
const cache = new Map<string, { url: string; expires: number }>();
const pending = new Map<string, Promise<string | null>>();

async function signedUrl(path: string): Promise<string | null> {
  const hit = cache.get(path);
  if (hit && hit.expires > Date.now()) return hit.url;
  const inFlight = pending.get(path);
  if (inFlight) return inFlight;
  const job = supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, LINK_SECONDS)
    .then(({ data }) => {
      pending.delete(path);
      if (!data?.signedUrl) return null;
      cache.set(path, { url: data.signedUrl, expires: Date.now() + (LINK_SECONDS - 300) * 1000 });
      return data.signedUrl;
    });
  pending.set(path, job);
  return job;
}

/** A short-lived link for a photo the signed-in member is allowed to see, or null. */
export function usePhotoUrl(path?: string | null) {
  const [state, setState] = useState<{ path: string | null; url: string | null }>(() => ({
    path: path ?? null,
    url: path ? cache.get(path)?.url ?? null : null,
  }));
  useEffect(() => {
    if (!path) return;
    let alive = true;
    signedUrl(path).then((u) => {
      if (alive) setState({ path, url: u });
    });
    return () => {
      alive = false;
    };
  }, [path]);
  if (!path) return null;
  // Until the new link arrives, never show the previous photo for a different path.
  return state.path === path ? state.url : null;
}

function base64ToBytes(b64: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Uint8Array(256);
  for (let i = 0; i < chars.length; i++) lookup[chars.charCodeAt(i)] = i;
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = lookup[clean.charCodeAt(i)];
    const b = lookup[clean.charCodeAt(i + 1)];
    const c = lookup[clean.charCodeAt(i + 2)];
    const d = lookup[clean.charCodeAt(i + 3)];
    out[o++] = (a << 2) | (b >> 4);
    if (i + 2 < clean.length) out[o++] = ((b & 15) << 4) | (c >> 2);
    if (i + 3 < clean.length) out[o++] = ((c & 3) << 6) | d;
  }
  return out.slice(0, o);
}

/**
 * Lets the member choose a photo, crops it square, shrinks it, uploads it and makes it their
 * profile photo. Returns the new path, or null if they cancelled.
 */
export async function chooseAndUploadPhoto(uid: string, oldPath?: string | null): Promise<string | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  if (picked.canceled || !picked.assets?.[0]) return null;

  const ref = await ImageManipulator.manipulate(picked.assets[0].uri).resize({ width: 512 }).renderAsync();
  const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  if (!saved.base64) throw new Error('Could not read the photo. Please try another one.');

  const path = `${uid}/${Date.now()}.jpg`;
  const { error: upErr } = await supabase.storage
    .from(BUCKET)
    .upload(path, base64ToBytes(saved.base64), { contentType: 'image/jpeg', upsert: false });
  if (upErr) throw upErr;

  const { error } = await supabase.rpc('set_photo', { p_path: path });
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw error;
  }
  if (oldPath) await supabase.storage.from(BUCKET).remove([oldPath]);
  return path;
}

/** Deletes every photo file the member has stored (used before deleting their account). */
/** Removes every photo file in a member's folder. Throws if any are left (US-PRIV-03). */
export async function removeAllMyPhotos(uid: string) {
  for (let round = 0; round < 10; round++) {
    const { data, error } = await supabase.storage.from(BUCKET).list(uid, { limit: 100 });
    if (error) throw error;
    const paths = (data ?? []).filter((f) => f.name && !f.name.startsWith('.')).map((f) => `${uid}/${f.name}`);
    if (!paths.length) return;
    const { error: rmErr } = await supabase.storage.from(BUCKET).remove(paths);
    if (rmErr) throw rmErr;
    paths.forEach((p) => cache.delete(p));
  }
  throw new Error('PHOTOS_REMAIN');
}

/** Staff (US-PRIV-03): remove photo files whose owner no longer has an account. */
export async function removeOrphanPhotos(paths: string[]) {
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await supabase.storage.from(BUCKET).remove(paths.slice(i, i + 100));
    if (error) throw error;
  }
}

export async function removePhoto(oldPath?: string | null) {
  const { error } = await supabase.rpc('set_photo', { p_path: null });
  if (error) throw error;
  if (oldPath) {
    cache.delete(oldPath);
    await supabase.storage.from(BUCKET).remove([oldPath]);
  }
}
