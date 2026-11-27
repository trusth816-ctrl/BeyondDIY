import { Button } from '@/components/ui';
import { PropertiesScreen } from '@/features/shared-screens';

export default function OwnerProperties() {
  return (
    <PropertiesScreen
      title="Properties"
      account
      emptyMessage="Add your first property to start reporting and fixing problems with verified tradespeople.">
      <Button label="Add property (coming in Part 3)" kind="locked" icon="add" style={{ marginTop: 0, marginBottom: 12 }} />
    </PropertiesScreen>
  );
}
