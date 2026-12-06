import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { Alert, Button, Card, Check, Field, LoadState, Select } from '../../components/ui';
import { rpc, type AdminPlan } from '../../lib/api';
import { friendly } from '../../lib/errors';
import { poundsInput, readInt, readPercent, readPounds } from '../../lib/format';
import { useAsync } from '../../lib/use-async';

type Audience = 'landlord' | 'homeowner' | 'agency';

export default function PlanEdit() {
  const { code = 'new' } = useParams();
  const isNew = code === 'new';
  const nav = useNavigate();
  const q = useAsync(async () => (isNew ? null : (await rpc<AdminPlan[]>('admin_plans')).find((p) => p.code === code) ?? null), [code]);
  const [f, setF] = useState({
    code: '', name: '', audience: 'landlord' as Audience, description: '', features: '', monthly: '', propertyMax: '', extra: '',
    managers: '', commission: '', perProperty: '', minimum: '', active: true, sort: '50',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string | boolean) => setF((s) => ({ ...s, [k]: v }));

  useEffect(() => {
    const p = q.data;
    if (!p) return;
    setF({
      code: p.code, name: p.name, audience: p.audience, description: p.description ?? '', features: p.features.join('\n'),
      monthly: poundsInput(p.monthly_pence), propertyMax: p.property_max?.toString() ?? '', extra: poundsInput(p.extra_property_pence),
      managers: p.manager_limit?.toString() ?? '', commission: p.commission_bps == null ? '' : String(p.commission_bps / 100),
      perProperty: poundsInput(p.per_property_pence), minimum: poundsInput(p.min_monthly_pence), active: p.is_active, sort: String(p.sort_order),
    });
  }, [q.data]);

  async function save() {
    const nums = {
      monthly: readPounds(f.monthly), propertyMax: readInt(f.propertyMax), extra: readPounds(f.extra), managers: readInt(f.managers),
      commission: readPercent(f.commission), perProperty: readPounds(f.perProperty), minimum: readPounds(f.minimum), sort: readInt(f.sort),
    };
    const bad = Object.entries(nums).find(([, v]) => Number.isNaN(v));
    if (bad) return setError(`Check the number in “${bad[0]}”. Use plain numbers like 9.99 or 25.`);
    setBusy(true);
    setError(null);
    try {
      await rpc('admin_save_plan', {
        p_code: f.code, p_name: f.name, p_audience: f.audience, p_description: f.description || null,
        p_features: f.features.split('\n').map((s) => s.trim()).filter(Boolean),
        p_monthly_pence: nums.monthly, p_property_max: nums.propertyMax, p_extra_property_pence: nums.extra, p_manager_limit: nums.managers,
        p_commission_bps: nums.commission, p_per_property_pence: nums.perProperty, p_min_monthly_pence: nums.minimum,
        p_is_active: f.active, p_sort_order: nums.sort,
      });
      nav('/admin/plans');
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  const agency = f.audience === 'agency';
  return (
    <>
      <p><Link to="/admin/plans">← Plans</Link></p>
      <h1>{isNew ? 'New plan' : `Edit ${f.name || code}`}</h1>
      <LoadState loading={q.loading && !isNew && !q.data} error={q.error} onRetry={q.reload}>
        {!isNew && !q.loading && !q.data ? <Alert>Plan not found.</Alert> : (
          <Card>
            <div className="two">
              <div>
                <Field label="Code (can’t change later)" value={f.code} onChange={(v) => set('code')(v.toLowerCase())} hint="Small letters, numbers or _, e.g. pro_plus"
                  maxLength={40} />
                <Field label="Name" value={f.name} onChange={set('name')} maxLength={40} />
                {isNew ? (
                  <Select<Audience> label="For" value={f.audience} onChange={set('audience')} options={[
                    { value: 'landlord', label: 'Landlords' }, { value: 'homeowner', label: 'Homeowners' }, { value: 'agency', label: 'Agencies' },
                  ]} />
                ) : <p className="small muted">For: {f.audience}</p>}
                <Field label="Description" value={f.description} onChange={set('description')} maxLength={300} />
                <Field label="Features (one per line, up to 8)" value={f.features} onChange={set('features')} multiline />
              </div>
              <div>
                {agency ? (
                  <>
                    <Field label="Price per property (£ a month)" value={f.perProperty} onChange={set('perProperty')} inputMode="decimal" />
                    <Field label="Minimum (£ a month)" value={f.minimum} onChange={set('minimum')} inputMode="decimal" />
                  </>
                ) : (
                  <>
                    <Field label="Price (£ a month, 0 = free)" value={f.monthly} onChange={set('monthly')} inputMode="decimal" />
                    <Field label="Properties included (blank = no limit)" value={f.propertyMax} onChange={set('propertyMax')} inputMode="numeric" />
                    <Field label="Each extra property (£ a month, blank = not allowed)" value={f.extra} onChange={set('extra')} inputMode="decimal" />
                  </>
                )}
                <Field label="Managers allowed (blank = unlimited)" value={f.managers} onChange={set('managers')} inputMode="numeric" />
                <Field label="Commission on jobs (%; blank = the default setting)" value={f.commission} onChange={set('commission')} inputMode="decimal" />
                <Field label="Order on the price list" value={f.sort} onChange={set('sort')} inputMode="numeric" />
                <Check label="On sale (new people can choose it)" checked={f.active} onChange={set('active')} />
              </div>
            </div>
            {error ? <Alert>{error}</Alert> : null}
            <p className="small muted">Saving is recorded in the change log. Existing subscribers keep their price. (confirm price-change notice terms in your Terms)</p>
            <Button busy={busy} onClick={() => void save()}>Save plan</Button>
          </Card>
        )}
      </LoadState>
    </>
  );
}
