import { Screen } from '@/components/screen';
import { AppText, Card } from '@/components/ui';
import { AccountPanel } from '@/features/account-panel';

/**
 * Beyond DIY staff accounts have no work screens in the phone app. Staff tools (concerns, suspensions,
 * verification, plans, offers, settings, staff, audit log) are in the staff web dashboard, which
 * requires two-factor sign-in. Keeping them out of the app means a lost phone can't expose them.
 */
export default function StaffHome() {
  return (
    <Screen title="Staff account">
      <Card tone="tint" animate={false}>
        <AppText variant="bodyBold">Use the staff dashboard</AppText>
        <AppText>
          Staff work is done in the Beyond DIY staff dashboard on a computer, with two-factor sign-in. Open the dashboard link you were given
          and sign in with this email.
        </AppText>
      </Card>
      <AccountPanel />
    </Screen>
  );
}
