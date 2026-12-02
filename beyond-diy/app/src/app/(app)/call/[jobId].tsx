import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { ErrorState, LoadingState } from '@/components/screen';
import { AppText, Button, Card } from '@/components/ui';
import { getVideoCallUrl, openVideoCallInBrowser } from '@/features/video/api';
import { useQuery } from '@/hooks/use-query';
import { colors } from '@/theme/tokens';

/**
 * The video call, inside the app (works in Expo Go: no native video code needed).
 * The page is LiveKit's open-source meeting page, joined with a personal token
 * from our server. Only that page is allowed to load in this screen.
 */
export default function CallScreen() {
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const q = useQuery(() => getVideoCallUrl(jobId));
  const [pageError, setPageError] = useState<string | null>(null);

  function leave() {
    router.back();
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <AppText variant="bodyBold" style={{ color: colors.white, flex: 1 }} accessibilityRole="header">
          Video call
        </AppText>
        {q.data && Platform.OS !== 'web' ? (
          <Button label="Open in browser" kind="secondary" style={styles.barButton} onPress={() => void openVideoCallInBrowser(q.data!)} />
        ) : null}
        <Button label="Leave" kind="danger" icon="call" style={styles.barButton} onPress={leave} />
      </View>

      {q.loading && !q.data ? (
        <View style={styles.center}>
          <LoadingState label="Connecting the call" />
        </View>
      ) : q.error || !q.data ? (
        <View style={styles.center}>
          <ErrorState message={q.error ?? 'The video call couldn’t start.'} onRetry={q.reload} />
        </View>
      ) : Platform.OS === 'web' ? (
        // In a web browser the call opens in its own tab (a browser can't show it inside this page with camera access).
        <View style={styles.center}>
          <Card animate={false}>
            <AppText variant="bodyBold">Your call is ready</AppText>
            <AppText style={{ marginTop: 6 }}>
              It opens in a new tab. Allow your camera and microphone when asked. When the call ends, come back to this tab.
            </AppText>
            <Button label="Join the video call" icon="videocam" onPress={() => void openVideoCallInBrowser(q.data!)} />
          </Card>
        </View>
      ) : pageError ? (
        <View style={styles.center}>
          <ErrorState message={pageError} onRetry={() => setPageError(null)} />
          <Button label="Open the call in the browser" kind="secondary" onPress={() => void openVideoCallInBrowser(q.data!)} />
        </View>
      ) : (
        <WebView
          source={{ uri: q.data }}
          style={styles.web}
          // Camera and microphone inside the app.
          mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          javaScriptEnabled
          domStorageEnabled
          // Only LiveKit's meeting page may load here; anything else opens nowhere.
          originWhitelist={['https://meet.livekit.io']}
          onShouldStartLoadWithRequest={(r) => r.url.startsWith('https://meet.livekit.io') || r.url === 'about:blank'}
          setSupportMultipleWindows={false}
          onError={() => setPageError('The call page couldn’t load. Check your connection.')}
          onHttpError={(e) => (e.nativeEvent.statusCode >= 500 ? setPageError('The call service is busy. Try again in a minute.') : undefined)}
          accessibilityLabel="Video call"
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ink },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 6 },
  barButton: { marginTop: 0, paddingHorizontal: 12 },
  center: { flex: 1, backgroundColor: colors.surface, padding: 16, justifyContent: 'center' },
  web: { flex: 1, backgroundColor: colors.ink },
});
