import { RoleTabs } from '@/components/role-tabs';

/** Beyond DIY super admin (account type "admin", set in the Supabase SQL editor only). */
export default function Layout() {
  return (
    <RoleTabs
      tabs={[
        { name: 'plans', title: 'Plans', icon: 'pricetags' },
        { name: 'offers', title: 'Offers', icon: 'gift' },
        { name: 'settings', title: 'Settings', icon: 'settings' },
      ]}
    />
  );
}
