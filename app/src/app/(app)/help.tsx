import { Linking } from 'react-native';

import { Screen } from '@/components/screen';
import { AppText, Button, Card } from '@/components/ui';
import { colors } from '@/theme/tokens';

/**
 * Help (opened by the floating button). The scripted assistant arrives in Part 2.
 * No floating button is shown on this screen.
 */
export default function Help() {
  return (
    <Screen title="Help" subtitle="Beyond DIY assistant" back>
      <Card tone="emergency" animate={false}>
        <AppText variant="bodyBold" style={{ color: colors.emergency }}>
          Emergency? Don’t use chat.
        </AppText>
        <AppText>Fire, smoke, sparks or someone in danger: call 999. Smell gas: call 0800 002 001.</AppText>
        <Button label="Call 999" kind="danger" icon="call" onPress={() => void Linking.openURL('tel:999')} />
        <Button label="Call Gas Emergency 0800 002 001" kind="danger" icon="flame" onPress={() => void Linking.openURL('tel:0800002001')} />
      </Card>
      <Card tone="grey" animate={false}>
        <AppText variant="bodyBold">The assistant is coming in Part 2</AppText>
        <AppText variant="small">
          It will answer common questions with scripted replies. It is not a person, and it never gives gas or mains
          electrics DIY advice.
        </AppText>
      </Card>
    </Screen>
  );
}
