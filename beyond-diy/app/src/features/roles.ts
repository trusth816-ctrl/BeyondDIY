import type { AccountType, SignUpType } from '@/lib/auth';

export const ROLE_OPTIONS: { type: Exclude<SignUpType, 'tenant'>; title: string; subtitle: string }[] = [
  { type: 'owner', title: 'Landlord', subtitle: 'I let rental properties' },
  { type: 'homeowner', title: 'Homeowner', subtitle: 'I own the home I live in' },
  { type: 'manager', title: 'Manager', subtitle: 'I manage properties for landlords' },
  { type: 'tradesperson', title: 'Tradesperson', subtitle: 'I do repair and maintenance work' },
  { type: 'worker', title: 'Worker', subtitle: 'I work for a tradesperson or company (invite needed)' },
];

export const ROLE_LABEL: Record<AccountType, string> = {
  owner: 'Landlord',
  manager: 'Manager',
  tenant: 'Tenant',
  homeowner: 'Homeowner',
  tradesperson: 'Tradesperson',
  worker: 'Worker',
  team_member: 'Beyond DIY team',
  admin: 'Admin',
};

export function isSignUpRole(v: unknown): v is Exclude<SignUpType, 'tenant'> {
  return ROLE_OPTIONS.some((r) => r.type === v);
}
