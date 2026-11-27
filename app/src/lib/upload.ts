/**
 * Upload photos and PDFs to PRIVATE storage. Files can only be opened by people
 * the database allows (owners and assigned managers), using short-lived links.
 */
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as WebBrowser from 'expo-web-browser';
import { Alert } from 'react-native';

import { supabase } from './supabase';

const MAX_BYTES = 10 * 1024 * 1024; // matches the bucket limit
const ALLOWED: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/heic': 'heic',
  'application/pdf': 'pdf',
};

type Picked = { uri: string; mimeType: string; size: number | null };

function chooseSource(): Promise<'camera' | 'library' | 'pdf' | null> {
  return new Promise((resolve) => {
    Alert.alert('Add a document', 'Choose where it comes from', [
      { text: 'Take a photo', onPress: () => resolve('camera') },
      { text: 'Choose a photo', onPress: () => resolve('library') },
      { text: 'Choose a PDF', onPress: () => resolve('pdf') },
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
    ]);
  });
}

async function pick(): Promise<Picked | null> {
  const source = await chooseSource();
  if (!source) return null;
  if (source === 'pdf') {
    const res = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true, multiple: false });
    if (res.canceled || !res.assets?.[0]) return null;
    const a = res.assets[0];
    return { uri: a.uri, mimeType: a.mimeType ?? 'application/pdf', size: a.size ?? null };
  }
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Camera not allowed', 'You can allow camera access for Expo Go in your iPhone Settings.');
      return null;
    }
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7, exif: false };
  const res = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (res.canceled || !res.assets?.[0]) return null;
  const a = res.assets[0];
  return { uri: a.uri, mimeType: a.mimeType ?? 'image/jpeg', size: a.fileSize ?? null };
}

/**
 * Lets the person pick a photo or PDF and uploads it to
 * property-documents/{organisationId}/{propertyId}/{label}-{time}.{ext}.
 * Returns the stored path, or null if cancelled. Throws a friendly Error on problems.
 */
export async function pickAndUploadPropertyFile(organisationId: string, propertyId: string, label: string): Promise<string | null> {
  const file = await pick();
  if (!file) return null;
  const ext = ALLOWED[file.mimeType.toLowerCase()];
  if (!ext) throw new Error('Please choose a photo (JPG, PNG, HEIC) or a PDF.');
  if (file.size !== null && file.size > MAX_BYTES) throw new Error('That file is over 10 MB. Please choose a smaller one.');

  const bytes = await new File(file.uri).arrayBuffer();
  if (bytes.byteLength > MAX_BYTES) throw new Error('That file is over 10 MB. Please choose a smaller one.');

  const safeLabel = label.replace(/[^a-z0-9_-]/gi, '').slice(0, 30) || 'document';
  const path = `${organisationId}/${propertyId}/${safeLabel}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from('property-documents').upload(path, bytes, {
    contentType: file.mimeType,
    upsert: false,
  });
  if (error) throw new Error('The upload did not work. Check your connection and try again.');
  return path;
}

/** Opens a stored file using a link that stops working after 60 seconds. */
export async function openPropertyFile(path: string): Promise<void> {
  const { data, error } = await supabase.storage.from('property-documents').createSignedUrl(path, 60);
  if (error || !data?.signedUrl) throw new Error('This file could not be opened.');
  await WebBrowser.openBrowserAsync(data.signedUrl);
}
