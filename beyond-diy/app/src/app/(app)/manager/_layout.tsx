import { RoleTabs } from '@/components/role-tabs';

export default function Layout() {
  return (
    <RoleTabs
      tabs={[
        { name: 'landlords', title: 'Landlords', icon: 'business' },
        { name: 'issues', title: 'Issues', icon: 'construct' },
        { name: 'account', title: 'Account', icon: 'person' },
      ]}
    />
  );
}
