import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import type { PickedFile } from './api';
import { Alert } from '@/lib/alert';

/** Asks how to add the file (camera, photos or a PDF) and returns it, or null if cancelled. */
export function chooseFile(): Promise<PickedFile | null> {
  // In a web browser, one chooser covers camera, photos and PDFs.
  if (Platform.OS === 'web') return fromFiles();
  return new Promise((resolve) => {
    Alert.alert('Add a document', 'Take a clear photo of every page, or choose a PDF.', [
      { text: 'Take photo', onPress: () => void fromCamera().then(resolve) },
      { text: 'Choose photo', onPress: () => void fromLibrary().then(resolve) },
      { text: 'Choose PDF', onPress: () => void fromFiles().then(resolve) },
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
    ]);
  });
}

async function fromCamera(): Promise<PickedFile | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('Camera not allowed', 'Allow camera access in your phone’s Settings, or choose a photo instead.');
    return null;
  }
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7, exif: false });
  const a = res.canceled ? null : res.assets[0];
  return a ? { uri: a.uri, mimeType: a.mimeType ?? 'image/jpeg', name: a.fileName ?? 'photo.jpg', size: a.fileSize ?? null } : null;
}

async function fromLibrary(): Promise<PickedFile | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, exif: false });
  const a = res.canceled ? null : res.assets[0];
  return a ? { uri: a.uri, mimeType: a.mimeType ?? 'image/jpeg', name: a.fileName ?? 'photo.jpg', size: a.fileSize ?? null } : null;
}

async function fromFiles(): Promise<PickedFile | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true, multiple: false });
  const a = res.canceled ? null : res.assets[0];
  return a ? { uri: a.uri, mimeType: a.mimeType ?? 'application/pdf', name: a.name, size: a.size ?? null } : null;
}
