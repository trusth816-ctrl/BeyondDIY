import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { ChoiceChips, SectionTitle } from '@/components/form';
import { ErrorState } from '@/components/screen';
import { AppText, Banner, Button, Card, Chip, TextField } from '@/components/ui';
import { useInterval } from '@/hooks/use-interval';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/errors';
import { formatPence, MAX_QUOTE_PENCE, parsePounds } from '@/lib/money';
import { colors, MIN_TOUCH } from '@/theme/tokens';

import { ATTEND_LABELS, loadJobMoney, sendQuote, withdrawQuote, type AttendWindow, type NewLine } from './api';
import { MoneyRow } from './parts';

const ATTEND: AttendWindow[] = ['today', 'tomorrow', 'this_week'];
const MAX_LINES = 20;
type DraftLine = { key: string; description: string; qty: string; price: string };
const newLine = (): DraftLine => ({ key: String(Date.now() + Math.random()), description: '', qty: '1', price: '' });

/** Quotes on the tradesperson's job page: send, wait, take back, parts, and "couldn't agree". */
export function TradeQuotes({ jobId, jobStatus, triageDone, onChanged }: { jobId: string; jobStatus: string; triageDone: boolean; onChanged: () => void }) {
  const q = useQuery(() => loadJobMoney(jobId));
  useInterval(q.reload, 15000, jobStatus === 'service_fee_quoted' || jobStatus === 'parts_quoted');
  const [fee, setFee] = useState('');
  const [attend, setAttend] = useState<AttendWindow | null>(null);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([newLine()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  if (!q.data) return null;
  const money = q.data;
  const pending = money.quotes.find((x) => x.status === 'submitted');
  const feeQuote = money.quotes.find((x) => x.kind === 'service_fee' && x.status === 'accepted');
  const partsQuote = money.quotes.find((x) => x.kind === 'parts' && x.status === 'accepted');
  const lastDeclined = [...money.quotes].reverse().find((x) => x.status === 'declined');

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      q.reload();
      onChanged();
    } catch (e) {
      setError(friendlyError(e, 'That didn’t work. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  function sendFee() {
    const pence = parsePounds(fee);
    if (pence === null) return setError('Enter your service fee in pounds, for example 80 or 80.00.');
    if (!attend) return setError('Choose when you can attend.');
    void run(async () => {
      await sendQuote(jobId, 'service_fee', [{ description: 'Service fee (inspection and diagnosis)', quantity: 1, unitPence: pence }], attend, note);
      setFee('');
      setNote('');
    });
  }

  function sendParts() {
    const parsed: NewLine[] = [];
    for (const [i, l] of lines.entries()) {
      const qty = Number(l.qty);
      const price = parsePounds(l.price);
      if (!l.description.trim()) return setError(`Line ${i + 1}: describe the part.`);
      if (!Number.isInteger(qty) || qty < 1 || qty > 999) return setError(`Line ${i + 1}: quantity must be a whole number from 1 to 999.`);
      if (price === null) return setError(`Line ${i + 1}: enter the price in pounds.`);
      parsed.push({ description: l.description.slice(0, 200), quantity: qty, unitPence: price });
    }
    const total = parsed.reduce((s, l) => s + l.quantity * l.unitPence, 0);
    if (total > MAX_QUOTE_PENCE) return setError('The parts total must be under £100,000.');
    void run(async () => {
      await sendQuote(jobId, 'parts', parsed, null, note);
      setLines([newLine()]);
      setNote('');
    });
  }

  const partsTotal = lines.reduce((s, l) => s + (Number.isInteger(Number(l.qty)) ? Number(l.qty) : 0) * (parsePounds(l.price) ?? 0), 0);

  return (
    <>
      <SectionTitle hint="Beyond DIY’s commission is added on top for the landlord, so you receive your full price.">Quotes</SectionTitle>
      {error ? <Banner text={error} /> : null}

      {money.dispute ? (
        <Card tone="grey" animate={false}>
          <AppText variant="bodyBold">Ended before the work: standard rule used</AppText>
          <MoneyRow label="You receive" pence={money.dispute.tradespersonShare} strong />
        </Card>
      ) : null}

      {feeQuote ? <MoneyRow label="Service fee (held until the job is done)" pence={feeQuote.subtotal} /> : null}
      {partsQuote ? (
        <>
          <MoneyRow label="Parts (accepted)" pence={partsQuote.subtotal} />
          <AppText variant="small">You’re paid the parts as soon as you add the supplier invoice below.</AppText>
        </>
      ) : null}

      {lastDeclined && !pending && (jobStatus === 'accepted' || jobStatus === 'service_fee_held') ? (
        <Banner tone="attention" text={`Your ${lastDeclined.kind === 'parts' ? 'parts' : 'service fee'} quote was declined${lastDeclined.declineReason ? `: “${lastDeclined.declineReason}”` : '.'} You can send a new one.`} />
      ) : null}

      {pending ? (
        <Card tone="tint" animate={false}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <AppText variant="bodyBold">{pending.kind === 'parts' ? 'Parts quote sent' : 'Service fee quote sent'}</AppText>
            <Chip label="Waiting" tone="attention" />
          </View>
          <MoneyRow label="You receive" pence={pending.subtotal} strong />
          {pending.attendWindow ? <AppText variant="small">Can attend: {ATTEND_LABELS[pending.attendWindow]}</AppText> : null}
          <AppText variant="small">The landlord accepts or declines.</AppText>
          <Button label="Take back this quote" kind="secondary" loading={busy} onPress={() => void run(() => withdrawQuote(pending.id))} />
        </Card>
      ) : null}

      {jobStatus === 'accepted' && !pending && !triageDone ? (
        <AppText variant="small">Do the video call first. Your quote unlocks once you record that a visit is needed.</AppText>
      ) : null}
      {jobStatus === 'accepted' && !pending && triageDone ? (
        <Card animate={false}>
          <AppText variant="bodyBold">Send your quote</AppText>
          <TextField label="Service fee (inspection and diagnosis), £" value={fee} onChangeText={setFee} keyboardType="decimal-pad" placeholder="80.00" maxLength={10} />
          <ChoiceChips label="You can attend" options={ATTEND.map((a) => ({ value: a, label: ATTEND_LABELS[a] }))} value={attend} onChange={setAttend} />
          <TextField label="Note to the landlord (optional)" value={note} onChangeText={setNote} multiline maxLength={500} />
          <AppText variant="small">The landlord accepts or declines. Parts are quoted after you inspect.</AppText>
          <Button label="Send quote" icon="send" loading={busy} onPress={sendFee} />
        </Card>
      ) : null}

      {jobStatus === 'service_fee_held' && !pending ? (
        <Card animate={false}>
          <AppText variant="bodyBold">Parts quote (after inspection)</AppText>
          {lines.map((l, i) => (
            <View key={l.key} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: colors.line, paddingTop: i ? 8 : 0 }}>
              <TextField label={`Part ${i + 1}`} value={l.description} onChangeText={(v) => setLines((cur) => cur.map((x) => (x.key === l.key ? { ...x, description: v } : x)))} maxLength={200} placeholder="Pressure relief valve" />
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
                <View style={{ width: 80 }}>
                  <TextField label="Qty" value={l.qty} onChangeText={(v) => setLines((cur) => cur.map((x) => (x.key === l.key ? { ...x, qty: v.replace(/[^0-9]/g, '') } : x)))} keyboardType="number-pad" maxLength={3} />
                </View>
                <View style={{ flex: 1 }}>
                  <TextField label="Price each, £" value={l.price} onChangeText={(v) => setLines((cur) => cur.map((x) => (x.key === l.key ? { ...x, price: v } : x)))} keyboardType="decimal-pad" maxLength={10} />
                </View>
                {lines.length > 1 ? (
                  <Pressable
                    onPress={() => setLines((cur) => cur.filter((x) => x.key !== l.key))}
                    style={{ minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove part ${i + 1}`}>
                    <Ionicons name="trash-outline" size={22} color={colors.muted} />
                  </Pressable>
                ) : null}
              </View>
            </View>
          ))}
          {lines.length < MAX_LINES ? <Button label="Add another part" kind="secondary" icon="add" onPress={() => setLines((cur) => [...cur, newLine()])} /> : null}
          <MoneyRow label="Parts total (you receive)" pence={partsTotal} strong />
          <TextField label="Note to the landlord (optional)" value={note} onChangeText={setNote} multiline maxLength={500} />
          <Button label="Send parts quote" icon="send" loading={busy} onPress={sendParts} />
          <AppText variant="small">No parts needed? Add your evidence below and close the job once the work is done.</AppText>
        </Card>
      ) : null}

      {jobStatus === 'service_fee_held' || jobStatus === 'parts_quoted' ? (
        <Button label="We couldn’t agree" kind="secondary" icon="git-compare-outline" onPress={() => router.push({ pathname: '/dispute/[jobId]', params: { jobId } })} />
      ) : null}
      {feeQuote && jobStatus !== 'settled_by_dispute_rule' ? (
        <AppText variant="small">
          Total so far for you: {formatPence(feeQuote.subtotal + (partsQuote?.subtotal ?? 0))}
        </AppText>
      ) : null}
    </>
  );
}
