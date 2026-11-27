import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Button, LinkText, Logo, Title } from '@/components/ui';
import { colors, space } from '@/theme/tokens';

export default function Welcome() {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.center}>
        <Logo size={84} />
        <View style={{ marginTop: space.lg }}>
          <Title size={32}>Beyond DIY</Title>
        </View>
        <AppText center style={{ color: colors.muted, marginTop: space.xs }}>
          Verified tradespeople for your rental properties.
        </AppText>

        <View style={styles.actions}>
          <Button label="Sign in" onPress={() => router.push('/sign-in')} />
          <Button label="Create an account" kind="secondary" onPress={() => router.push('/choose-role')} />
        </View>
        <View style={{ marginTop: space.lg }}>
          <LinkText
            label="Have an invite code from your landlord?"
            hint="Join your home as a tenant"
            onPress={() => router.push('/join')}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xxl },
  actions: { alignSelf: 'stretch', marginTop: 30 },
});
