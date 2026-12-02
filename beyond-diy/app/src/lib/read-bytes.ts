import { File } from 'expo-file-system';
import { Platform } from 'react-native';

/** Read a picked photo or document into bytes, ready to upload. Works on phones and in a web browser. */
export async function readBytes(uri: string): Promise<ArrayBuffer> {
  if (Platform.OS === 'web') {
    // In a browser the picker gives a blob: or data: address for the chosen file.
    if (!/^(blob:|data:)/.test(uri)) throw new Error('That file couldn’t be read. Please choose it again.');
    const res = await fetch(uri);
    if (!res.ok) throw new Error('That file couldn’t be read. Please choose it again.');
    return res.arrayBuffer();
  }
  return new File(uri).arrayBuffer();
}
