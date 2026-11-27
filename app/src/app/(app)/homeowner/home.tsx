import { Button } from '@/components/ui';
import { PropertiesScreen } from '@/features/shared-screens';
import { useAuth } from '@/lib/auth';

export default function HomeownerHome() {
  const { profile } = useAuth();
  const first = profile?.full_name.split(' ')[0] ?? '';
  return (
    <PropertiesScreen title={`Hi ${first}`} subtitle="Your home" emptyMessage="Tell us about your home to get help from verified tradespeople.">
      <Button label="Report a problem (coming in Part 5)" kind="locked" icon="construct" style={{ marginTop: 0, marginBottom: 12 }} />
    </PropertiesScreen>
  );
}
