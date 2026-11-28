import { Linking } from 'react-native';

import { AppText, Button, Card } from '@/components/ui';
import { NUMBERS } from '@/features/assistant/safety';
import { colors } from '@/theme/tokens';

const tel = (n: string) => `tel:${n.replace(/\s/g, '')}`;

/** What to do now, for each kind of emergency. Red is used ONLY for emergencies. */
const STEPS: Record<string, { title: string; lines: string[]; numbers: ('999' | 'gas' | 'nie')[] }> = {
  gas: {
    title: 'Possible gas leak',
    lines: ['Leave the property now.', `From outside, call the Gas Emergency Line on ${NUMBERS.gasEmergency}.`, 'Don’t use switches, phones or flames inside.', 'Call 999 if anyone is unwell or in danger.'],
    numbers: ['gas', '999'],
  },
  carbon_monoxide: {
    title: 'Possible carbon monoxide',
    lines: ['Get everyone into fresh air now and leave doors open.', 'Call 999 if anyone has a headache, dizziness or sickness.', `Then call the Gas Emergency Line on ${NUMBERS.gasEmergency}.`, 'Don’t go back in until it’s safe.'],
    numbers: ['999', 'gas'],
  },
  fire_smoke: {
    title: 'Possible fire',
    lines: ['Get everyone out and close doors behind you.', 'Call 999.', 'Don’t go back inside.'],
    numbers: ['999'],
  },
  sparks: {
    title: 'Possible electrical danger',
    lines: ['Keep away and don’t touch it.', 'If there is fire or smoke, get out and call 999.', `For danger from the electricity supply, call NIE Networks on ${NUMBERS.nieNetworks}.`],
    numbers: ['999', 'nie'],
  },
  flooding_electrics: {
    title: 'Water near electrics',
    lines: ['Keep away from the water and anything electrical.', 'Don’t touch switches or sockets.', `Call 999 if anyone is in danger, or NIE Networks on ${NUMBERS.nieNetworks}.`],
    numbers: ['999', 'nie'],
  },
};

const GENERIC = {
  title: 'Possible emergency',
  lines: ['If anyone is in danger, leave the property and call 999.', `Gas smell: call ${NUMBERS.gasEmergency} from outside.`, 'Don’t use switches or naked flames.'],
  numbers: ['999', 'gas'] as ('999' | 'gas' | 'nie')[],
};

export function EmergencyCard({ kind }: { kind: string | null }) {
  const s = (kind && STEPS[kind]) || GENERIC;
  return (
    <Card tone="emergency" animate={false}>
      <AppText variant="bodyBold" style={{ color: colors.emergency }} accessibilityRole="header">
        {s.title}
      </AppText>
      {s.lines.map((l) => (
        <AppText key={l}>{l}</AppText>
      ))}
      {s.numbers.map((n) =>
        n === '999' ? (
          <Button key={n} label="Call 999" kind="danger" icon="call" onPress={() => void Linking.openURL('tel:999')} />
        ) : n === 'gas' ? (
          <Button key={n} label={`Gas Emergency ${NUMBERS.gasEmergency}`} kind="danger" icon="flame" onPress={() => void Linking.openURL(tel(NUMBERS.gasEmergency))} />
        ) : (
          <Button key={n} label={`NIE Networks ${NUMBERS.nieNetworks}`} kind="danger" icon="flash" onPress={() => void Linking.openURL(tel(NUMBERS.nieNetworks))} />
        ),
      )}
    </Card>
  );
}

/** The amber reminder on step 1 (matches the design). */
export function EmergencyReminder() {
  return (
    <Card tone="attention" animate={false}>
      <AppText variant="bodyBold">Gas smell, fire or CO alarm?</AppText>
      <AppText variant="small">Leave the property and call 999. Don’t wait for us to check your report.</AppText>
      <Button label="Call 999" kind="danger" icon="call" onPress={() => void Linking.openURL('tel:999')} />
    </Card>
  );
}
