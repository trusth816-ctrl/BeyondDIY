import { router } from 'expo-router';

import { Button } from '@/components/ui';
import { PropertiesScreen } from '@/features/shared-screens';

export default function OwnerProperties() {
  return (
    <PropertiesScreen
      title="Properties"
      account
      showManagers
      emptyMessage="Add your first property to start reporting and fixing problems with verified tradespeople.">
      <Button label="Add property" icon="add" onPress={() => router.push('/property/new')} style={{ marginTop: 0, marginBottom: 12 }} />
    </PropertiesScreen>
  );
}
