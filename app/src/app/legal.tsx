import { useLocalSearchParams } from 'expo-router';

import { Screen } from '@/components/screen';
import { AppText, Banner, Card } from '@/components/ui';
import { PRIVACY_NOTICE_VERSION, TERMS_VERSION } from '@/lib/validation';

/**
 * DRAFT privacy notice and terms. Placeholders only: a solicitor must write the
 * real text before any real user signs up (confirm).
 */
export default function Legal() {
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const isTerms = doc === 'terms';
  return (
    <Screen title={isTerms ? 'Terms of use' : 'Privacy notice'} subtitle={`Version ${isTerms ? TERMS_VERSION : PRIVACY_NOTICE_VERSION}`} back>
      <Banner tone="attention" text="DRAFT for the demo only. This is not the final legal text." />
      {isTerms ? (
        <Card animate={false}>
          <AppText variant="bodyBold">In short</AppText>
          <AppText>
            Beyond DIY connects landlords, homeowners and tenants with verified tradespeople in Northern Ireland. Only people
            registered and verified on the app may attend a job. Landlords approve every job and every price. Payments are
            held by our payment provider, not by Beyond DIY.
          </AppText>
        </Card>
      ) : (
        <Card animate={false}>
          <AppText variant="bodyBold">What we collect and why</AppText>
          <AppText>
            Your name, email and the details needed to arrange repairs at your home. Photos you add are shared only with your
            landlord or the tradesperson assigned to the job. We never ask tenants for ID or immigration documents. Data is
            stored in the UK. You can ask us to delete your account at any time.
          </AppText>
        </Card>
      )}
    </Screen>
  );
}
