import { Screen } from '@/components/screen';
import { AppText, Card } from '@/components/ui';
import { AccountPanel } from '@/features/account-panel';

/** Shown for an account with no app screens (for example, an unknown account type). */
export default function NoAccess() {
  return (
    <Screen title="No app screens">
      <Card tone="grey" animate={false}>
        <AppText>This account has no screens in the app. If you think this is wrong, contact Beyond DIY support.</AppText>
      </Card>
      <AccountPanel />
    </Screen>
  );
}
