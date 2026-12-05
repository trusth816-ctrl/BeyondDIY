/**
 * Plans, the Agency plan and the super-admin area (Part 11).
 * The database checks every rule (who may choose a plan, limits, admin only);
 * these functions only shape the data for the screens.
 */
import { supabase } from '@/lib/supabase';
import type { Period } from './pricing';

export type Plan = {
  code: string;
  name: string;
  audience: 'landlord' | 'homeowner' | 'agency';
  description: string | null;
  features: string[];
  monthlyPence: number | null;
  propertyMax: number | null;
  extraPropertyPence: number | null;
  managerLimit: number | null;
  perPropertyPence: number | null;
  minMonthlyPence: number | null;
  isBespoke: boolean;
};

export type Discount = { period: Period; months: number; discountBps: number };

export type MyPlan = {
  planCode: string;
  planName: string;
  status: 'active' | 'trialing' | 'past_due' | 'cancelled';
  period: Period;
  months: number;
  monthlyPence: number;
  discountBps: number;
  periodTotalPence: number;
  periodEnd: string | null;
  propertiesUsed: number;
  propertyMax: number | null;
  extraPropertyPence: number | null;
  extraProperties: number;
  agencyPaidProperties: number;
  managersUsed: number;
  managerLimit: number | null;
  onOffer: boolean;
  isLead: boolean;
  kind: 'landlord' | 'homeowner';
};

export type MyAgency = {
  status: 'none' | 'active' | 'trialing' | 'past_due';
  period: Period;
  months: number;
  perPropertyPence: number;
  minMonthlyPence: number;
  discountBps: number;
  propertiesCovered: number;
  monthlyPence: number;
  periodTotalPence: number;
  periodEnd: string | null;
};

type Row = Record<string, unknown>;
const num = (v: unknown): number | null => (v == null ? null : Number(v));

function toPlan(r: Row): Plan {
  return {
    code: r.code as string,
    name: r.name as string,
    audience: r.audience as Plan['audience'],
    description: (r.description as string | null) ?? null,
    features: (r.features as string[] | null) ?? [],
    monthlyPence: num(r.monthly_pence),
    propertyMax: num(r.property_max),
    extraPropertyPence: num(r.extra_property_pence),
    managerLimit: num(r.manager_limit),
    perPropertyPence: num(r.per_property_pence),
    minMonthlyPence: num(r.min_monthly_pence),
    isBespoke: Boolean(r.is_bespoke),
  };
}

export async function loadCatalogue(): Promise<{ plans: Plan[]; discounts: Discount[] }> {
  const [p, d] = await Promise.all([
    supabase.rpc('plan_catalogue'),
    supabase.from('billing_discounts').select('billing_period, months, discount_bps').order('months'),
  ]);
  if (p.error) throw p.error;
  if (d.error) throw d.error;
  return {
    plans: ((p.data ?? []) as Row[]).map(toPlan),
    discounts: ((d.data ?? []) as Row[]).map((r) => ({ period: r.billing_period as Period, months: Number(r.months), discountBps: Number(r.discount_bps) })),
  };
}

export async function loadMyPlan(): Promise<MyPlan> {
  const { data, error } = await supabase.rpc('my_plan');
  if (error) throw error;
  const r = ((data ?? []) as Row[])[0];
  if (!r) throw new Error('Not allowed');
  return {
    planCode: r.plan_code as string,
    planName: r.plan_name as string,
    status: r.status as MyPlan['status'],
    period: r.billing_period as Period,
    months: Number(r.months),
    monthlyPence: Number(r.monthly_pence),
    discountBps: Number(r.discount_bps),
    periodTotalPence: Number(r.period_total_pence),
    periodEnd: (r.current_period_end as string | null) ?? null,
    propertiesUsed: Number(r.properties_used),
    propertyMax: num(r.property_max),
    extraPropertyPence: num(r.extra_property_pence),
    extraProperties: Number(r.extra_properties),
    agencyPaidProperties: Number(r.agency_paid_properties),
    managersUsed: Number(r.managers_used),
    managerLimit: num(r.manager_limit),
    onOffer: Boolean(r.on_offer),
    isLead: Boolean(r.is_lead),
    kind: r.kind === 'homeowner' ? 'homeowner' : 'landlord',
  };
}

export async function choosePlan(code: string, period: Period, offerCode: string): Promise<void> {
  const { error } = await supabase.rpc('choose_plan', {
    p_plan_code: code,
    p_period: period,
    p_offer_code: offerCode.trim() === '' ? null : offerCode.trim().toUpperCase(),
  });
  if (error) throw error;
}

export async function loadMyAgency(): Promise<MyAgency> {
  const { data, error } = await supabase.rpc('my_agency');
  if (error) throw error;
  const r = ((data ?? []) as Row[])[0];
  if (!r) throw new Error('Not allowed');
  return {
    status: r.status as MyAgency['status'],
    period: r.billing_period as Period,
    months: Number(r.months),
    perPropertyPence: Number(r.per_property_pence),
    minMonthlyPence: Number(r.min_monthly_pence),
    discountBps: Number(r.discount_bps),
    propertiesCovered: Number(r.properties_covered),
    monthlyPence: Number(r.monthly_pence),
    periodTotalPence: Number(r.period_total_pence),
    periodEnd: (r.current_period_end as string | null) ?? null,
  };
}

export async function chooseAgencyPlan(period: Period): Promise<void> {
  const { error } = await supabase.rpc('choose_agency_plan', { p_period: period });
  if (error) throw error;
}

export async function cancelAgencyPlan(): Promise<void> {
  const { error } = await supabase.rpc('cancel_agency_plan');
  if (error) throw error;
}

export async function setLinkAgencyPays(linkId: string, on: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_link_agency_pays', { p_link_id: linkId, p_on: on });
  if (error) throw error;
}

/** For one manager link: is it paid by the manager's agency? (Manager side reads its own links.) */
export async function loadLinkAgencyPays(linkId: string): Promise<boolean> {
  const { data, error } = await supabase.from('manager_links').select('agency_pays').eq('id', linkId).maybeSingle();
  if (error) throw error;
  return Boolean(data?.agency_pays);
}

// ---------------------------------------------------------------- Super admin
export type AdminPlan = Plan & { commissionBps: number | null; isActive: boolean; sortOrder: number; subscribers: number };
export type AdminOffer = {
  id: string;
  code: string;
  name: string;
  planCode: string;
  freeMonths: number;
  places: number | null;
  used: number;
  endsAt: string | null;
  isActive: boolean;
};
export type AdminSetting = { key: string; value: number; description: string };
export type ChangeLogRow = { at: string; by: string; action: string; what: string; item: string | null; fields: string[] };
export type Overview = { organisations: number; paying: number; onOffer: number; agencies: number; monthlyRevenuePence: number };

export async function loadAdminPlans(): Promise<AdminPlan[]> {
  const { data, error } = await supabase.rpc('admin_plans');
  if (error) throw error;
  return ((data ?? []) as Row[]).map((r) => ({
    ...toPlan(r),
    commissionBps: num(r.commission_bps),
    isActive: Boolean(r.is_active),
    sortOrder: Number(r.sort_order),
    subscribers: Number(r.subscribers),
  }));
}

export type PlanDraft = {
  code: string;
  name: string;
  audience: Plan['audience'];
  description: string | null;
  features: string[];
  monthlyPence: number | null;
  propertyMax: number | null;
  extraPropertyPence: number | null;
  managerLimit: number | null;
  commissionBps: number | null;
  perPropertyPence: number | null;
  minMonthlyPence: number | null;
  isActive: boolean;
  sortOrder: number;
};

export async function saveAdminPlan(d: PlanDraft): Promise<void> {
  const { error } = await supabase.rpc('admin_save_plan', {
    p_code: d.code,
    p_name: d.name,
    p_audience: d.audience,
    p_description: d.description,
    p_features: d.features,
    p_monthly_pence: d.monthlyPence,
    p_property_max: d.propertyMax,
    p_extra_property_pence: d.extraPropertyPence,
    p_manager_limit: d.managerLimit,
    p_commission_bps: d.commissionBps,
    p_per_property_pence: d.perPropertyPence,
    p_min_monthly_pence: d.minMonthlyPence,
    p_is_active: d.isActive,
    p_sort_order: d.sortOrder,
  });
  if (error) throw error;
}

export async function setAdminDiscount(period: Period, bps: number): Promise<void> {
  const { error } = await supabase.rpc('admin_set_discount', { p_period: period, p_discount_bps: bps });
  if (error) throw error;
}

export async function loadAdminOffers(): Promise<AdminOffer[]> {
  const { data, error } = await supabase.rpc('admin_promotions');
  if (error) throw error;
  return ((data ?? []) as Row[]).map((r) => ({
    id: r.id as string,
    code: r.code as string,
    name: r.name as string,
    planCode: r.plan_code as string,
    freeMonths: Number(r.free_months),
    places: num(r.places),
    used: Number(r.used),
    endsAt: (r.ends_at as string | null) ?? null,
    isActive: Boolean(r.is_active),
  }));
}

export async function saveAdminOffer(o: {
  id: string | null;
  code: string;
  name: string;
  planCode: string;
  freeMonths: number;
  places: number | null;
  endsAt: string | null;
  isActive: boolean;
}): Promise<void> {
  const { error } = await supabase.rpc('admin_save_promotion', {
    p_id: o.id,
    p_code: o.code,
    p_name: o.name,
    p_plan_code: o.planCode,
    p_free_months: o.freeMonths,
    p_places: o.places,
    p_ends_at: o.endsAt,
    p_is_active: o.isActive,
  });
  if (error) throw error;
}

export async function loadAdminSettings(): Promise<AdminSetting[]> {
  const { data, error } = await supabase.rpc('admin_settings');
  if (error) throw error;
  return ((data ?? []) as Row[]).map((r) => ({ key: r.key as string, value: Number(r.int_value), description: r.description as string }));
}

export async function setAdminSetting(key: string, value: number): Promise<void> {
  const { error } = await supabase.rpc('admin_set_setting', { p_key: key, p_value: value });
  if (error) throw error;
}

export async function loadChangeLog(): Promise<ChangeLogRow[]> {
  const { data, error } = await supabase.rpc('admin_change_log', { p_limit: 40 });
  if (error) throw error;
  return ((data ?? []) as Row[]).map((r) => ({
    at: r.changed_at as string,
    by: r.changed_by as string,
    action: r.action as string,
    what: r.what as string,
    item: (r.item as string | null) ?? null,
    fields: (r.fields as string[] | null) ?? [],
  }));
}

export async function loadOverview(): Promise<Overview> {
  const { data, error } = await supabase.rpc('admin_overview');
  if (error) throw error;
  const r = ((data ?? []) as Row[])[0] ?? {};
  return {
    organisations: Number(r.organisations ?? 0),
    paying: Number(r.paying ?? 0),
    onOffer: Number(r.on_offer ?? 0),
    agencies: Number(r.agencies ?? 0),
    monthlyRevenuePence: Number(r.monthly_revenue_pence ?? 0),
  };
}
