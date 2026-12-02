import { Linking, Platform } from 'react-native';

/**
 * Open a web address outside the app.
 * In a browser we try a new tab first; if the browser blocks it (common on iPhone
 * after a short wait), we open it in the same tab instead. The session survives,
 * so the Back button returns to the app.
 */
export async function openExternal(url: string): Promise<void> {
  if (!/^(https:|tel:|mailto:)/i.test(url)) throw new Error('That link isn’t allowed.');
  if (Platform.OS === 'web') {
    if (!/^https:/i.test(url)) {
      window.location.href = url;
      return;
    }
    const w = window.open(url, '_blank');
    if (w) w.opener = null;
    else window.location.assign(url);
    return;
  }
  await Linking.openURL(url);
}
