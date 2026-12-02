import { RoleTabs } from '@/components/role-tabs';

export default function Layout() {
  return (
    <RoleTabs
      tabs={[
        { name: 'jobs', title: 'Jobs', icon: 'briefcase' },
        { name: 'verify', title: 'Verify', icon: 'shield-checkmark' },
      ]}
    />
  );
}
