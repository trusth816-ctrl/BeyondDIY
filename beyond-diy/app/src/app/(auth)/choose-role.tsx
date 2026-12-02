import { router } from 'expo-router';
import { useState } from 'react';

import { Screen } from '@/components/screen';
import { AppText, Button, Card, LinkText, OptionCard } from '@/components/ui';
import { ROLE_OPTIONS } from '@/features/roles';
import type { SignUpType } from '@/lib/auth';


export default function ChooseRole() {
  const [role, setRole] = useState<Exclude<SignUpType, 'tenant'>>('owner');

  return (
    <Screen title="Create account" subtitle="Who are you?" back>
      <AppText variant="small" style={{ marginBottom: 8 }} accessibilityRole="text">
        Choose one
      </AppText>
      {ROLE_OPTIONS.map((r) => (
        <OptionCard key={r.type} title={r.title} subtitle={r.subtitle} selected={role === r.type} onPress={() => setRole(r.type)} />
      ))}
      <Card tone="grey" animate={false}>
        <AppText variant="bodyBold">Are you a tenant?</AppText>
        <AppText style={{ color: '#5b6678' }}>Tenants join with an invite from their landlord.</AppText>
        <LinkText label="Enter invite code" onPress={() => router.push('/join')} />
      </Card>
      <Button label="Continue" onPress={() => router.push({ pathname: '/details', params: { role } })} />
    </Screen>
  );
}
