import { RoleTabs } from '@/components/role-tabs';

export default function Layout() {
  return (
    <RoleTabs
      tabs={[
        { name: 'properties', title: 'Properties', icon: 'home' },
        { name: 'issues', title: 'Issues', icon: 'construct' },
        { name: 'team', title: 'Team', icon: 'people' },
      ]}
    />
  );
}
