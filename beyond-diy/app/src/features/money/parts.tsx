import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { formatBps, formatPence } from '@/lib/money';
import { colors } from '@/theme/tokens';

import type { DisputePreview, Quote } from './api';

/** One "label ..... £0.00" line. */
export function MoneyRow({ label, pence, strong, muted }: { label: string; pence: number; strong?: boolean; muted?: boolean }) {
  return (
    <View style={[styles.row, strong && styles.total]} accessible accessibilityLabel={`${label}: ${formatPence(pence)}`}>
      <AppText variant={strong ? 'bodyBold' : 'body'} style={[{ flex: 1 }, muted && { color: colors.muted }]}>
        {label}
      </AppText>
      <AppText variant={strong ? 'bodyBold' : 'body'} style={muted ? { color: colors.muted } : undefined}>
        {formatPence(pence)}
      </AppText>
    </View>
  );
}

/** A quote's lines, commission and total, as the landlord sees it. */
export function QuoteBreakdown({ quote, who }: { quote: Quote; who: string }) {
  return (
    <View>
      {quote.kind === 'service_fee' ? (
        <MoneyRow label="Tradesperson service fee" pence={quote.subtotal} />
      ) : (
        <>
          {quote.lines.map((l) => (
            <MoneyRow key={l.lineNo} label={`${l.description}${l.quantity !== 1 ? ` ×${l.quantity}` : ''}`} pence={l.totalPence} />
          ))}
          <MoneyRow label="Parts price" pence={quote.subtotal} />
        </>
      )}
      <MoneyRow label={`Beyond DIY commission (${formatBps(quote.commissionBps)})`} pence={quote.commission} muted />
      <MoneyRow label="Total" pence={quote.total} strong />
      <AppText variant="small" style={{ marginTop: 4 }}>
        {who} receives the full {formatPence(quote.subtotal)}. Commission is added on top.
      </AppText>
    </View>
  );
}

/** The standard rule in plain words, with the real figures. */
export function DisputeRuleText({ p, who }: { p: Pick<DisputePreview, 'kept' | 'refunded' | 'keepBps' | 'tradesperson' | 'platform' | 'commissionBps'>; who: string }) {
  return (
    <AppText variant="small">
      If you can’t agree after the visit and before the work, {formatBps(p.keepBps)} of the service fee ({formatPence(p.kept)}) is kept:{' '}
      {formatPence(p.tradesperson)} to {who} and {formatPence(p.platform)} to Beyond DIY. The other {formatPence(p.refunded)}, including the commission, is refunded.
      Parts are only charged if a parts quote was accepted.
    </AppText>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 4 },
  total: { borderTopWidth: 1, borderTopColor: colors.line, marginTop: 4, paddingTop: 8 },
});
