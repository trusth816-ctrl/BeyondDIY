import { RoleTabs } from '@/components/role-tabs';

export default function Layout() {
  return (
    <RoleTabs
      tabs={[
        { name: 'jobs', title: 'Jobs', icon: 'briefcase' },
        { name: 'team', title: 'Team', icon: 'people' },
        { name: 'payouts', title: 'Payouts', icon: 'wallet' },
        { name: 'verify', title: 'Verify', icon: 'shield-checkmark' },
      ]}
    />
  );
}
