import { Stack } from 'expo-router';

import { useAuth } from '@/lib/auth';

/**
 * Signed-in area. Each account type only gets its own section of the app.
 * (This is for a tidy experience. The real protection is in the database:
 * even if someone forced their way to another screen, they would see no data.)
 */
export default function AppLayout() {
  const { profile } = useAuth();
  const t = profile?.account_type;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#ffffff' } }}>
      <Stack.Protected guard={t === 'owner'}>
        <Stack.Screen name="owner" />
      </Stack.Protected>
      <Stack.Protected guard={t === 'manager'}>
        <Stack.Screen name="manager" />
      </Stack.Protected>
      <Stack.Protected guard={t === 'tenant'}>
        <Stack.Screen name="tenant" />
        <Stack.Screen name="join-home" />
        <Stack.Screen name="about-stay" />
        <Stack.Screen name="my-home" />
      </Stack.Protected>
      <Stack.Protected guard={t === 'homeowner'}>
        <Stack.Screen name="homeowner" />
      </Stack.Protected>
      <Stack.Protected guard={t === 'tradesperson'}>
        <Stack.Screen name="trade" />
      </Stack.Protected>
      <Stack.Protected guard={t === 'worker'}>
        <Stack.Screen name="worker" />
      </Stack.Protected>
      <Stack.Protected guard={t === 'team_member'}>
        <Stack.Screen name="team" />
      </Stack.Protected>

      {/* Property pages: landlords, managers, homeowners and team members (data access is decided by the database). */}
      <Stack.Protected guard={t === 'owner' || t === 'manager' || t === 'homeowner' || t === 'team_member'}>
        <Stack.Screen name="property" />
      </Stack.Protected>

      {/* Reporting a problem and following a report: tenants and the property side. */}
      <Stack.Protected guard={t === 'tenant' || t === 'owner' || t === 'manager' || t === 'homeowner' || t === 'team_member'}>
        <Stack.Screen name="report" />
        <Stack.Screen name="issue" />
      </Stack.Protected>

      {/* A job, for the tradesperson or worker on it. */}
      <Stack.Protected guard={t === 'tradesperson' || t === 'worker'}>
        <Stack.Screen name="job" />
      </Stack.Protected>

      {/* Paying for a quote: property owners and homeowners only (managers can't approve prices). */}
      <Stack.Protected guard={t === 'owner' || t === 'homeowner'}>
        <Stack.Screen name="pay" />
      </Stack.Protected>
      {/* "We couldn't agree": the owner side or the tradesperson. */}
      <Stack.Protected guard={t === 'owner' || t === 'homeowner' || t === 'tradesperson'}>
        <Stack.Screen name="dispute" />
      </Stack.Protected>

      <Stack.Screen name="account" />
      <Stack.Screen name="help" options={{ presentation: 'modal' }} />
      <Stack.Screen name="concern" />
      <Stack.Screen name="no-access" />
    </Stack>
  );
}
