import { useState } from 'react';
import { Linking, View } from 'react-native';

import { Screen } from '@/components/screen';
import { AppText, Button, Card, Chip, TextField } from '@/components/ui';
import { colors } from '@/theme/tokens';

const TYPES = ['Someone not on the list', 'Safety', 'Behaviour', 'Fraud', 'Faulty parts'] as const;

/**
 * Report a concern. The layout follows the design; sending reports (and the
 * automatic suspension of the tradesperson) is built in Part 12.
 */
export default function Concern() {
  const [type, setType] = useState<(typeof TYPES)[number] | null>(null);
  const [details, setDetails] = useState('');
  return (
    <Screen title="Report a concern" subtitle="This goes to our team" back>
      <Card tone="emergency" animate={false}>
        <AppText style={{ color: colors.emergency }} accessibilityRole="alert">
          In an emergency, or if you feel unsafe now, call 999.
        </AppText>
        <Button label="Call 999" kind="danger" icon="call" onPress={() => void Linking.openURL('tel:999')} />
      </Card>
      <AppText variant="label" style={{ marginTop: 6, marginBottom: 4 }}>
        What kind of concern?
      </AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {TYPES.map((t) => (
          <Chip key={t} label={t} selected={type === t} onPress={() => setType(t)} />
        ))}
      </View>
      <TextField label="What happened?" value={details} onChangeText={setDetails} multiline maxLength={2000} />
      <AppText variant="small" style={{ marginBottom: 6 }}>
        A safety, harassment or fraud report suspends the tradesperson while we review it.
      </AppText>
      <Button label="Send report (coming in Part 12)" kind="locked" icon="send" />
      <AppText variant="small" style={{ marginTop: 8 }}>
        Don’t let anyone in who isn’t the person shown on your job.
      </AppText>
    </Screen>
  );
}
