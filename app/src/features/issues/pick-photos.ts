import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import type { PickedFile } from '@/features/property/api';
import { Alert } from '@/lib/alert';

/** Asks camera or photos, and returns up to `limit` photos (empty if cancelled). */
export function pickPhotos(limit: number): Promise<PickedFile[]> {
  if (limit <= 0) return Promise.resolve([]);
  // In a phone's web browser, the file chooser already offers "Take photo" or "Photo library".
  if (Platform.OS === 'web') return fromLibrary(limit);
  return new Promise((resolve) => {
    Alert.alert('Add photos', 'A clear photo helps the tradesperson bring the right parts.', [
      { text: 'Take photo', onPress: () => void fromCamera().then(resolve) },
      { text: 'Choose photos', onPress: () => void fromLibrary(limit).then(resolve) },
      { text: 'Cancel', style: 'cancel', onPress: () => resolve([]) },
    ]);
  });
}

const toFile = (a: ImagePicker.ImagePickerAsset): PickedFile => ({
  uri: a.uri,
  mimeType: a.mimeType ?? 'image/jpeg',
  name: a.fileName ?? 'photo.jpg',
  size: a.fileSize ?? null,
});

async function fromCamera(): Promise<PickedFile[]> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('Camera not allowed', 'Allow camera access in your phone’s Settings, or choose a photo instead.');
    return [];
  }
  // exif: false so the photo's GPS location is not uploaded.
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.6, exif: false });
  return res.canceled ? [] : res.assets.slice(0, 1).map(toFile);
}

async function fromLibrary(limit: number): Promise<PickedFile[]> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.6,
    exif: false,
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
  });
  return res.canceled ? [] : res.assets.slice(0, limit).map(toFile);
}
