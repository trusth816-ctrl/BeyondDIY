import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Screen } from '@/components/screen';
import { AppText, Card, Chip } from '@/components/ui';
import { formatDate } from '@/features/data';
import { ListStates } from '@/features/lists';
import { loadPayouts, type PayoutRow } from '@/features/money/api';
import { AccountButton } from '@/features/shared-screens';
import { useQuery } from '@/hooks/use-query';
import { formatPence } from '@/lib/money';
import { colors } from '@/theme/tokens';

const STATUS: Record<PayoutRow['status'], { label: string; tone: 'teal' | 'attention' | 'verified' | 'grey' }> = {
  held: { label: 'Held', tone: 'teal' },
  awaiting_invoice: { label: 'Needs invoice', tone: 'attention' },
  paid_out: { label: 'Paid', tone: 'verified' },
  released: { label: 'Paid', tone: 'verified' },
  partly_refunded: { label: 'Standard rule', tone: 'grey' },
  refunded: { label: 'Refunded', tone: 'grey' },
};

function Total({ label, pence, hint }: { label: string; pence: number; hint: string }) {
  return (
    <Card animate={false} style={{ flex: 1 }}>
      <AppText variant="small">{label}</AppText>
      <AppText variant="h2" style={{ color: colors.ink }}>
        {formatPence(pence)}
      </AppText>
      <AppText variant="small">{hint}</AppText>
    </Card>
  );
}

/** What a tradesperson is owed: their full price, never reduced by commission. */
export default function TradePayouts() {
  const q = useQuery(loadPayouts);
  const rows = q.data ?? [];
  const held = rows.filter((r) => r.status === 'held').reduce((s, r) => s + r.amount, 0);
  const needsInvoice = rows.filter((r) => r.status === 'awaiting_invoice').reduce((s, r) => s + r.amount, 0);
  const paid = rows.filter((r) => ['paid_out', 'released', 'partly_refunded'].includes(r.status)).reduce((s, r) => s + r.amount, 0);

  return (
    <Screen title="Payouts" subtitle="Paid through PayPal (placeholder)" headerRight={<AccountButton />} refreshing={q.loading} onRefresh={q.reload}>
      <Card tone="grey" animate={false}>
        <AppText variant="small">
          Demo: PayPal isn’t connected, so no money moves yet. You always receive your full price. Beyond DIY’s commission is added on top for the customer.
        </AppText>
      </Card>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Total label="Held for jobs in progress" pence={held} hint="Paid when the job is done" />
        <Total label="Paid to you" pence={paid} hint="Total so far" />
      </View>
      {needsInvoice > 0 ? <Total label="Parts waiting for an invoice" pence={needsInvoice} hint="Upload the supplier invoice to get paid" /> : null}

      <AppText variant="h2" accessibilityRole="header" style={{ marginTop: 12 }}>
        Recent
      </AppText>
      <ListStates q={q} empty={{ title: 'Nothing yet', message: 'When a landlord accepts your quote, the money appears here.', icon: 'wallet-outline' }}>
        {(list) =>
          list.map((r) => (
            <Pressable
              key={`${r.jobId}-${r.kind}`}
              onPress={() => router.push({ pathname: '/job/[id]', params: { id: r.jobId } })}
              accessibilityRole="button"
              accessibilityLabel={`${r.category}, ${r.kind === 'parts' ? 'parts' : 'service fee'}, ${formatPence(r.amount)}, ${STATUS[r.status].label}. Open job`}>
              <Card animate={false}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <AppText variant="bodyBold">
                      {r.category} · {r.kind === 'parts' ? 'parts' : 'service fee'}
                    </AppText>
                    <AppText variant="small">
                      {r.jobCode} · {formatDate(r.updatedAt)}
                    </AppText>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <AppText variant="bodyBold">{formatPence(r.amount)}</AppText>
                    <Chip label={STATUS[r.status].label} tone={STATUS[r.status].tone} />
                  </View>
                </View>
              </Card>
            </Pressable>
          ))
        }
      </ListStates>
    </Screen>
  );
}
