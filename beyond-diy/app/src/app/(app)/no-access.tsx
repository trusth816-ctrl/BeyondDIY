import { Screen } from '@/components/screen';
import { AppText, Card } from '@/components/ui';
import { AccountPanel } from '@/features/account-panel';

/** Admin accounts have no screens: admin work is done in the Supabase SQL editor. */
export default function NoAccess() {
  return (
    <Screen title="No app screens">
      <Card tone="grey" animate={false}>
        <AppText>This account type has no screens in the app. Admin work is done in the Supabase SQL editor.</AppText>
      </Card>
      <AccountPanel />
    </Screen>
  );
}
