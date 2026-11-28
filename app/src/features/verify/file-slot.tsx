import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Alert } from 'react-native';

import { Button } from '@/components/ui';
import type { PickedFile } from '@/features/property/api';
import { chooseFile } from '@/features/property/pick-file';
import { useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/errors';

import { uploadVerificationFile } from './api';

async function selfie(): Promise<PickedFile | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('Camera not allowed', 'Allow camera access in your phone’s Settings to take a live selfie.');
    return null;
  }
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.6, exif: false, cameraType: ImagePicker.CameraType.front });
  const a = res.canceled ? null : res.assets[0];
  return a ? { uri: a.uri, mimeType: a.mimeType ?? 'image/jpeg', name: 'selfie.jpg', size: a.fileSize ?? null } : null;
}

/** One document slot: "+ ID front" until added, then "✓ ID front". Uploads straight away. */
export function FileSlot({ label, path, onChange, selfieOnly, onError }: { label: string; path: string | null; onChange: (p: string) => void; selfieOnly?: boolean; onError: (m: string) => void }) {
  const { profile } = useAuth();
  const [busy, setBusy] = useState(false);

  async function pick() {
    if (!profile) return;
    const file = selfieOnly ? await selfie() : await chooseFile();
    if (!file) return;
    setBusy(true);
    try {
      onChange(await uploadVerificationFile(profile.id, label.toLowerCase().replace(/\s+/g, '-'), file));
    } catch (e) {
      onError(friendlyError(e, 'The upload didn’t work. Check your connection and try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      label={path ? `✓ ${label} (tap to replace)` : `+ ${label}`}
      kind="secondary"
      icon={selfieOnly ? 'camera' : 'document-attach-outline'}
      onPress={() => void pick()}
      loading={busy}
    />
  );
}
