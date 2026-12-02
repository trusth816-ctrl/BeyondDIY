import { RoleTabs } from '@/components/role-tabs';

export default function Layout() {
  return (
    <RoleTabs
      tabs={[
        { name: 'properties', title: 'Properties', icon: 'home' },
        { name: 'account', title: 'Account', icon: 'person' },
      ]}
    />
  );
}
