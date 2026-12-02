import { RoleTabs } from '@/components/role-tabs';

export default function Layout() {
  return (
    <RoleTabs
      tabs={[
        { name: 'home', title: 'Home', icon: 'home' },
        { name: 'history', title: 'History', icon: 'time' },
        { name: 'account', title: 'Account', icon: 'person' },
      ]}
    />
  );
}
