import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { colourFor } from '@/components/post-card';
import { Avatar, Button, Chip, ErrorText, Field, Header, Screen, Small, confirmAction, s, goBack } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { chooseAndUploadPhoto, removePhoto } from '@/lib/photos';
import { friendlyError, supabase } from '@/lib/supabase';
import { C, F } from '@/theme';

export default function EditProfile() {
  const { profile, refreshProfile } = useAuth();
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [city, setCity] = useState(profile?.city ?? '');
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!profile) return null;

  async function save() {
    setBusy(true);
    const { error } = await supabase.from('profiles').update({ bio: bio.trim() || null, city: city.trim() || null }).eq('id', profile!.id);
    setBusy(false);
    if (error) return setErr(friendlyError(error));
    await refreshProfile();
    goBack('/profile');
  }

  async function changePhoto() {
    setErr(null);
    setPhotoBusy(true);
    try {
      const path = await chooseAndUploadPhoto(profile!.id, profile!.photo_path);
      if (path) await refreshProfile();
    } catch (e) {
      setErr(friendlyError(e as Error));
    } finally {
      setPhotoBusy(false);
    }
  }

  function deletePhoto() {
    confirmAction('Remove your photo?', 'Members will see your initial instead.', 'Remove', async () => {
      setErr(null);
      setPhotoBusy(true);
      try {
        await removePhoto(profile!.photo_path);
        await refreshProfile();
      } catch (e) {
        setErr(friendlyError(e as Error));
      } finally {
        setPhotoBusy(false);
      }
    });
  }

  async function setVisibility(v: 'members' | 'connections') {
    setErr(null);
    const { error } = await supabase.from('profiles').update({ photo_visibility: v }).eq('id', profile!.id);
    if (error) return setErr(friendlyError(error));
    await refreshProfile();
  }

  return (
    <Screen footer={<Button label="Save" onPress={save} loading={busy} />}>
      <Header title="Edit profile" />
      <View style={{ gap: 18, marginTop: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <Avatar name={profile.display_name} color={colourFor(profile.display_name)} size={84} photo={profile.photo_path} />
          <View style={{ flex: 1, gap: 8 }}>
            <Button label={profile.photo_path ? 'Change photo' : 'Add a photo'} kind="secondary" onPress={changePhoto} loading={photoBusy} style={{ height: 44 }} />
            {profile.photo_path ? (
              <Pressable accessibilityRole="button" onPress={deletePhoto} hitSlop={6}>
                <Text style={{ fontFamily: F.bold, fontSize: 13, color: C.emberLight }}>Remove photo</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
        <View style={{ gap: 8 }}>
          <Text style={s.label}>Who can see my photo</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="All members" selected={profile.photo_visibility === 'members'} onPress={() => setVisibility('members')} />
            <Chip label="Only friends and matches" selected={profile.photo_visibility === 'connections'} onPress={() => setVisibility('connections')} />
          </View>
          <Small>Everyone else sees your initial. A clear, recent photo of you works best. No children or other people, please.</Small>
        </View>
        <Field
          label="About you"
          value={bio}
          onChangeText={setBio}
          multiline
          maxLength={300}
          placeholder="A few lines about what you enjoy and what you're looking for here."
          hint={`${bio.length}/300 · Don't include phone numbers, social handles or your ex's details.`}
        />
        <Field label="City" value={city} onChangeText={setCity} placeholder="Bengaluru" />
        <ErrorText>{err}</ErrorText>
      </View>
    </Screen>
  );
}
