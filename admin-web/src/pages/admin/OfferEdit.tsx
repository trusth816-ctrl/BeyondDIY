import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { Alert, Button, Card, Check, Field, LoadState, Select } from '../../components/ui';
import { rpc, type AdminOffer, type AdminPlan } from '../../lib/api';
import { friendly } from '../../lib/errors';
import { readInt } from '../../lib/format';
import { useAsync } from '../../lib/use-async';

export default function OfferEdit() {
  const { id = 'new' } = useParams();
  const isNew = id === 'new';
  const nav = useNavigate();
  const q = useAsync(async () => {
    const [offers, plans] = await Promise.all([isNew ? Promise.resolve([] as AdminOffer[]) : rpc<AdminOffer[]>('admin_promotions'), rpc<AdminPlan[]>('admin_plans')]);
    return { offer: offers.find((o) => o.id === id) ?? null, plans: plans.filter((p) => p.audience !== 'agency') };
  }, [id]);
  const [f, setF] = useState({ code: '', name: '', plan: '', months: '3', places: '', ends: '', active: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string | boolean) => setF((s) => ({ ...s, [k]: v }));

  useEffect(() => {
    const o = q.data?.offer;
    if (o) setF({ code: o.code, name: o.name, plan: o.plan_code, months: String(o.free_months), places: o.places?.toString() ?? '', ends: o.ends_at?.slice(0, 10) ?? '', active: o.is_active });
    else if (q.data?.plans[0] && !f.plan) setF((s) => ({ ...s, plan: q.data?.plans.find((p) => p.monthly_pence)?.code ?? q.data?.plans[0]?.code ?? '' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data]);

  async function save() {
    const months = readInt(f.months);
    const places = readInt(f.places);
    if (months == null || Number.isNaN(months) || Number.isNaN(places)) return setError('Check the numbers.');
    setBusy(true);
    setError(null);
    try {
      await rpc('admin_save_promotion', {
        p_id: isNew ? null : id, p_code: f.code, p_name: f.name, p_plan_code: f.plan, p_free_months: months, p_places: places,
        p_ends_at: f.ends ? new Date(`${f.ends}T23:59:00`).toISOString() : null, p_is_active: f.active,
      });
      nav('/admin/offers');
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p><Link to="/admin/offers">← Offers</Link></p>
      <h1>{isNew ? 'New offer' : `Edit ${f.code}`}</h1>
      <LoadState loading={q.loading && !q.data} error={q.error} onRetry={q.reload}>
        {!isNew && q.data && !q.data.offer ? <Alert>Offer not found.</Alert> : (
          <Card>
            <Field label="Code people type" value={f.code} onChange={(v) => set('code')(v.toUpperCase().replace(/[^A-Z0-9]/g, ''))} maxLength={20} hint="4 to 20 letters or numbers, e.g. BELFAST100" />
            <Field label="Name (shown to people)" value={f.name} onChange={set('name')} maxLength={80} />
            <Select label="Plan" value={f.plan} onChange={set('plan')} options={(q.data?.plans ?? []).map((p) => ({ value: p.code, label: `${p.name} (${p.audience})` }))} />
            <Field label="Free months (1–24)" value={f.months} onChange={set('months')} inputMode="numeric" />
            <Field label="Places (blank = no limit)" value={f.places} onChange={set('places')} inputMode="numeric" />
            <Field label="Last day (blank = no end)" type="date" value={f.ends} onChange={set('ends')} />
            <Check label="Live (people can use it)" checked={f.active} onChange={set('active')} />
            {error ? <Alert>{error}</Alert> : null}
            <Button busy={busy} onClick={() => void save()}>Save offer</Button>
          </Card>
        )}
      </LoadState>
    </>
  );
}
