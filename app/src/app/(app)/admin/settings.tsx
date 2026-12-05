import { useState } from 'react';
import { View } from 'react-native';

import { SectionTitle } from '@/components/form';
import { Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, TextField } from '@/components/ui';
import { loadAdminSettings, loadCatalogue, loadChangeLog, setAdminDiscount, setAdminSetting } from '@/features/plans/api';
import { PERIOD_LABEL, type Period } from '@/features/plans/pricing';
import { AccountButton } from '@/features/shared-screens';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/errors';

const WHAT: Record<string, string> = {
  plans: 'Plan',
  plan_prices: 'Plan price',
  billing_discounts: 'Discount',
  promotions: 'Offer',
  app_settings: 'Setting',
  feature_flags: 'Feature switch',
};

/** "20" or "7.5" (%) to basis points; NaN when invalid. */
function pctToBps(v: string): number {
  const m = /^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(v.trim());
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : NaN;
}

export default function AdminSettings() {
  const cat = useQuery(loadCatalogue);
  const settings = useQuery(loadAdminSettings);
  const log = useQuery(loadChangeLog);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  function reloadAll() {
    cat.reload();
    settings.reload();
    log.reload();
  }

  async function run(key: string, fn: () => Promise<void>, label: string) {
    setBusy(key);
    setError(null);
    setSaved(null);
    try {
      await fn();
      setSaved(`✓ ${label} saved.`);
      setDraft((d) => {
        const next = { ...d };
        delete next[key];
        return next;
      });
      reloadAll();
    } catch (e) {
      setError(friendlyError(e, 'That wasn’t saved. Please try again.'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen title="Settings" subtitle="Discounts, commission and switches" refreshing={settings.loading} onRefresh={reloadAll} headerRight={<AccountButton />}>
      {error ? <Banner text={error} /> : null}
      {saved ? <Banner tone="verified" text={saved} /> : null}

      <SectionTitle hint="For paying upfront. Applies to new sign-ups.">Discounts</SectionTitle>
      {(cat.data?.discounts ?? [])
        .filter((d) => d.period !== 'monthly')
        .map((d) => {
          const key = `discount:${d.period}`;
          const value = draft[key] ?? String(d.discountBps / 100);
          return (
            <Card key={d.period} animate={false}>
              <TextField label={`${PERIOD_LABEL[d.period as Period]} (% off)`} value={value} onChangeText={(v) => setDraft({ ...draft, [key]: v })} keyboardType="decimal-pad" />
              <Button
                label="Save"
                kind="secondary"
                disabled={draft[key] === undefined}
                loading={busy === key}
                onPress={() => {
                  const bps = pctToBps(value);
                  if (Number.isNaN(bps)) return setError('Enter a percentage like 10 or 12.5.');
                  void run(key, () => setAdminDiscount(d.period, bps), `${PERIOD_LABEL[d.period as Period]} discount`);
                }}
              />
            </Card>
          );
        })}

      <SectionTitle hint="Whole numbers. 800 bps = 8%. 1 = on, 0 = off.">Settings</SectionTitle>
      {(settings.data ?? []).map((s) => {
        const key = `setting:${s.key}`;
        const value = draft[key] ?? String(s.value);
        return (
          <Card key={s.key} animate={false}>
            <AppText variant="bodyBold">{s.key}</AppText>
            <AppText variant="small">{s.description}</AppText>
            <View style={{ marginTop: 4 }}>
              <TextField label="Value" value={value} onChangeText={(v) => setDraft({ ...draft, [key]: v })} keyboardType="number-pad" />
            </View>
            <Button
              label="Save"
              kind="secondary"
              disabled={draft[key] === undefined}
              loading={busy === key}
              onPress={() => {
                if (!/^\d{1,8}$/.test(value.trim())) return setError('Enter a whole number from 0.');
                void run(key, () => setAdminSetting(s.key, Number(value.trim())), s.key);
              }}
            />
          </Card>
        );
      })}

      <SectionTitle hint="Newest first">Change history</SectionTitle>
      <Card animate={false}>
        {(log.data ?? []).length === 0 ? (
          <AppText variant="small">No changes yet.</AppText>
        ) : (
          (log.data ?? []).map((c, i) => (
            <AppText key={`${c.at}-${i}`} variant="small" style={{ marginBottom: 6 }}>
              {new Date(c.at).toLocaleString('en-GB')} · {c.by} · {c.action === 'INSERT' ? 'added' : c.action === 'DELETE' ? 'removed' : 'changed'}{' '}
              {WHAT[c.what] ?? c.what}
              {c.item ? ` (${c.item.length > 20 ? `${c.item.slice(0, 8)}…` : c.item})` : ''}
              {c.fields.length > 0 && c.action === 'UPDATE' ? `: ${c.fields.join(', ')}` : ''}
            </AppText>
          ))
        )}
      </Card>
      <AppText variant="small" style={{ marginTop: 10 }}>
        Only Beyond DIY admin accounts can open this area. Admin accounts are created in the Supabase SQL editor, never in the app.
      </AppText>
    </Screen>
  );
}
