import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ChoiceChips, DateField, SwitchRow } from '@/components/form';
import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, TextField } from '@/components/ui';
import { loadAdminOffers, loadAdminPlans, saveAdminOffer } from '@/features/plans/api';
import { useQuery } from '@/hooks/use-query';
import { isoToUk, ukToIso } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';

/** Super admin: add or change a launch offer. */
export default function EditOffer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const q = useQuery(async () => {
    const [offers, plans] = await Promise.all([loadAdminOffers(), loadAdminPlans()]);
    return { offer: isNew ? null : (offers.find((o) => o.id === id) ?? null), plans: plans.filter((p) => p.audience !== 'agency' && p.isActive) };
  });
  const [code, setCode] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [plan, setPlan] = useState<string | null>(null);
  const [months, setMonths] = useState<string | null>(null);
  const [places, setPlaces] = useState<string | null>(null);
  const [endsOn, setEndsOn] = useState<string | null>(null);
  const [active, setActive] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (q.loading && !q.data) {
    return (
      <Screen title="Offer" back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data || (!isNew && !q.data.offer)) {
    return (
      <Screen title="Offer" back>
        <ErrorState message={q.error ?? 'Offer not found.'} onRetry={q.reload} />
      </Screen>
    );
  }
  const o = q.data.offer;
  const v = {
    code: code ?? o?.code ?? '',
    name: name ?? o?.name ?? '',
    plan: plan ?? o?.planCode ?? 'growth',
    months: months ?? String(o?.freeMonths ?? 6),
    places: places ?? (o?.places == null ? '' : String(o.places)),
    endsOn: endsOn ?? isoToUk(o?.endsAt),
    active: active ?? o?.isActive ?? true,
  };

  async function save() {
    const m = /^\d{1,2}$/.test(v.months.trim()) ? Number(v.months) : NaN;
    const p = v.places.trim() === '' ? null : /^\d{1,6}$/.test(v.places.trim()) ? Number(v.places) : NaN;
    if (Number.isNaN(m) || (p !== null && Number.isNaN(p))) return setError('Free months and places must be whole numbers.');
    const endIso = v.endsOn.trim() === '' ? null : ukToIso(v.endsOn);
    if (v.endsOn.trim() !== '' && !endIso) return setError('Enter the last day as DD/MM/YYYY, or leave it blank.');
    setBusy(true);
    setError(null);
    try {
      await saveAdminOffer({
        id: isNew ? null : id,
        code: v.code,
        name: v.name,
        planCode: v.plan,
        freeMonths: m,
        places: p,
        endsAt: endIso ? `${endIso}T23:59:59Z` : null,
        isActive: v.active,
      });
      router.back();
    } catch (e) {
      setError(friendlyError(e, 'The offer was not saved. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title={isNew ? 'New offer' : v.code} subtitle={!isNew && o ? `${o.used} used so far` : undefined} back>
      {error ? <Banner text={error} /> : null}
      <Card animate={false}>
        <TextField label="Code customers type (letters and numbers)" value={v.code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={20} />
        <TextField label="Name (for you)" value={v.name} onChangeText={setName} maxLength={80} />
        <ChoiceChips label="Plan it’s for" value={v.plan} onChange={setPlan} options={q.data.plans.map((p) => ({ value: p.code, label: p.name }))} />
        <TextField label="Free months" value={v.months} onChangeText={setMonths} keyboardType="number-pad" />
        <TextField label="Places (blank = no limit)" value={v.places} onChangeText={setPlaces} keyboardType="number-pad" />
        <DateField label="Last day (optional)" value={v.endsOn} onChange={setEndsOn} showError />
        <SwitchRow label="Offer is on" value={v.active} onChange={setActive} />
        <AppText variant="small">Each landlord can use an offer once. After the free months, they move to the plan’s normal price.</AppText>
      </Card>
      <Button label="Save offer" icon="save-outline" onPress={() => void save()} loading={busy} />
    </Screen>
  );
}
