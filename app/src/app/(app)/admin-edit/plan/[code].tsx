import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ChoiceChips, SectionTitle, SwitchRow } from '@/components/form';
import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, TextField } from '@/components/ui';
import { loadAdminPlans, saveAdminPlan, type AdminPlan, type Plan } from '@/features/plans/api';
import { parsePriceAllowZero, poundsInput } from '@/features/plans/pricing';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/errors';

type Form = {
  code: string;
  name: string;
  audience: Plan['audience'];
  description: string;
  features: string;
  monthly: string;
  propertyMax: string;
  extra: string;
  managerLimit: string;
  commission: string;
  perProperty: string;
  minMonthly: string;
  isActive: boolean;
  sortOrder: string;
};

const toForm = (p: AdminPlan | null): Form => ({
  code: p?.code ?? '',
  name: p?.name ?? '',
  audience: p?.audience ?? 'landlord',
  description: p?.description ?? '',
  features: (p?.features ?? []).join('\n'),
  monthly: poundsInput(p?.monthlyPence ?? null),
  propertyMax: p?.propertyMax == null ? '' : String(p.propertyMax),
  extra: poundsInput(p?.extraPropertyPence ?? null),
  managerLimit: p?.managerLimit == null ? '' : String(p.managerLimit),
  commission: p?.commissionBps == null ? '' : String(p.commissionBps / 100),
  perProperty: poundsInput(p?.perPropertyPence ?? null),
  minMonthly: poundsInput(p?.minMonthlyPence ?? null),
  isActive: p?.isActive ?? true,
  sortOrder: String(p?.sortOrder ?? 50),
});

/** Blank = null; otherwise a whole number, or NaN when it isn't one. */
const intOrNull = (v: string): number | null => (v.trim() === '' ? null : /^\d{1,6}$/.test(v.trim()) ? Number(v.trim()) : NaN);
const priceOrNull = (v: string): number | null => (v.trim() === '' ? null : (parsePriceAllowZero(v) ?? NaN));
const pctToBps = (v: string): number | null => {
  if (v.trim() === '') return null;
  const m = /^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(v.trim());
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : NaN;
};

/** Super admin: change a plan's price, limits and features, or add a new plan. */
export default function EditPlan() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const isNew = code === 'new';
  const q = useQuery(async () => (isNew ? null : ((await loadAdminPlans()).find((p) => p.code === code) ?? null)));
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (q.loading && q.data === null && !isNew) {
    return (
      <Screen title="Plan" back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || (!isNew && !q.data)) {
    return (
      <Screen title="Plan" back>
        <ErrorState message={q.error ?? 'Plan not found.'} onRetry={q.reload} />
      </Screen>
    );
  }
  const f = form ?? toForm(q.data ?? null);
  const set = (patch: Partial<Form>) => setForm({ ...f, ...patch });
  const agency = f.audience === 'agency';

  async function save() {
    const values = {
      monthlyPence: priceOrNull(f.monthly),
      propertyMax: intOrNull(f.propertyMax),
      extraPropertyPence: priceOrNull(f.extra),
      managerLimit: intOrNull(f.managerLimit),
      commissionBps: pctToBps(f.commission),
      perPropertyPence: priceOrNull(f.perProperty),
      minMonthlyPence: priceOrNull(f.minMonthly),
      sortOrder: intOrNull(f.sortOrder) ?? 50,
    };
    const bad = Object.entries(values).find(([, v]) => typeof v === 'number' && Number.isNaN(v));
    if (bad) return setError('Check the numbers: prices like 9.99, limits as whole numbers, commission like 8 or 7.5.');
    setBusy(true);
    setError(null);
    try {
      await saveAdminPlan({
        code: f.code,
        name: f.name,
        audience: f.audience,
        description: f.description.trim() === '' ? null : f.description,
        features: f.features.split('\n'),
        ...values,
        isActive: f.isActive,
      });
      router.back();
    } catch (e) {
      setError(friendlyError(e, 'The plan was not saved. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title={isNew ? 'New plan' : f.name || 'Plan'} subtitle={isNew ? undefined : `Code: ${f.code}`} back>
      {error ? <Banner text={error} /> : null}
      {!isNew ? <Banner tone="tint" text="Existing customers keep the price they signed up at. New prices apply to new sign-ups and plan changes." /> : null}
      <Card animate={false}>
        {isNew ? (
          <>
            <TextField label="Code (small letters, no spaces)" value={f.code} onChangeText={(v) => set({ code: v })} autoCapitalize="none" maxLength={40} />
            <ChoiceChips
              label="Who it’s for"
              value={f.audience}
              onChange={(v) => set({ audience: v })}
              options={[
                { value: 'landlord', label: 'Landlords' },
                { value: 'homeowner', label: 'Homeowners' },
                { value: 'agency', label: 'Agencies' },
              ]}
            />
          </>
        ) : null}
        <TextField label="Name" value={f.name} onChangeText={(v) => set({ name: v })} maxLength={40} />
        <TextField label="Short description" value={f.description} onChangeText={(v) => set({ description: v })} maxLength={300} multiline />
        <TextField label="Features (one per line, up to 8)" value={f.features} onChangeText={(v) => set({ features: v })} multiline />
      </Card>

      <SectionTitle>Price</SectionTitle>
      <Card animate={false}>
        {agency ? (
          <>
            <TextField label="Price per property a month (£)" value={f.perProperty} onChangeText={(v) => set({ perProperty: v })} keyboardType="decimal-pad" />
            <TextField label="Minimum a month (£)" value={f.minMonthly} onChangeText={(v) => set({ minMonthly: v, monthly: v })} keyboardType="decimal-pad" />
          </>
        ) : (
          <>
            <TextField label="Price a month (£, 0 = free, blank = agreed with customer)" value={f.monthly} onChangeText={(v) => set({ monthly: v })} keyboardType="decimal-pad" />
            <TextField label="Property limit (blank = no limit)" value={f.propertyMax} onChangeText={(v) => set({ propertyMax: v })} keyboardType="number-pad" />
            <TextField label="Price per extra property above the limit (£, blank = hard limit)" value={f.extra} onChangeText={(v) => set({ extra: v })} keyboardType="decimal-pad" />
            {f.audience === 'landlord' ? (
              <TextField label="Manager limit (blank = unlimited)" value={f.managerLimit} onChangeText={(v) => set({ managerLimit: v })} keyboardType="number-pad" />
            ) : null}
          </>
        )}
        <TextField label="Commission on jobs (% , blank = default)" value={f.commission} onChangeText={(v) => set({ commission: v })} keyboardType="decimal-pad" />
        <AppText variant="small">The default commission is a setting on the Settings tab.</AppText>
      </Card>

      <SectionTitle>Show</SectionTitle>
      <Card animate={false}>
        <SwitchRow label="Plan is on" hint="Off = hidden from new customers. Existing customers stay on it." value={f.isActive} onChange={(v) => set({ isActive: v })} />
        <TextField label="Order in the list" value={f.sortOrder} onChangeText={(v) => set({ sortOrder: v })} keyboardType="number-pad" />
      </Card>
      <Button label="Save plan" icon="save-outline" onPress={() => void save()} loading={busy} />
    </Screen>
  );
}
