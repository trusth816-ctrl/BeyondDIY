import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';

import { AppText, Button, Card } from '@/components/ui';
import { colors, fonts } from '@/theme/tokens';

import { inviteMessage } from './api';

/**
 * Shows a new invite code ONCE (only a scrambled copy is stored, so it can't be
 * shown again later; a new code can be made instead).
 */
export function InviteCodeCard({ code, expiresAt, address }: { code: string; expiresAt: string; address: string }) {
  const [copied, setCopied] = useState(false);
  const pretty = `${code.slice(0, 4)}-${code.slice(4)}`;
  const date = new Date(expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <Card tone="outline" animate={false}>
      <AppText variant="small">Invite code</AppText>
      <Text
        selectable
        style={styles.code}
        maxFontSizeMultiplier={1.4}
        accessibilityLabel={`Invite code: ${code.split('').join(' ')}`}>
        {pretty}
      </Text>
      <AppText variant="small">One tenant · expires {date}</AppText>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button
          label={copied ? 'Copied' : 'Copy'}
          kind="secondary"
          icon={copied ? 'checkmark' : 'copy-outline'}
          style={{ flex: 1 }}
          onPress={async () => {
            await Clipboard.setStringAsync(pretty);
            setCopied(true);
          }}
        />
        <Button
          label="Share code"
          icon="share-outline"
          style={{ flex: 1 }}
          onPress={() => void Share.share({ message: inviteMessage(code, address, expiresAt) })}
        />
      </View>
      <AppText variant="small" style={{ marginTop: 8 }}>
        For security we only show this code now. If it’s lost, make a new one from the tenant’s page.
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  code: { fontFamily: fonts.title, fontSize: 34, letterSpacing: 3, color: colors.ink, marginVertical: 6 },
});
