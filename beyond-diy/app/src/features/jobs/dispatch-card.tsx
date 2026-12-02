import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ChoiceChips } from '@/components/form';
import { AppText, Banner, Button, Card, Chip, LinkText } from '@/components/ui';
import { useInterval, useSecondsLeft } from '@/hooks/use-interval';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/errors';
import { colors } from '@/theme/tokens';

import { CATEGORY_LABELS, MAIN_CATEGORIES, MORE_CATEGORIES, type CategoryCode } from '../issues/triage';
import { BADGE_LABELS, loadDispatch, loadTradesperson, retryDispatch, setJobCategory, tickDispatch, type Tradesperson } from './api';

const DONE = ['closed', 'settled_by_dispute_rule', 'cancelled'];
const minutesFor = (km: number | null) => (km === null ? null : Math.max(5, Math.ceil((km / 30) * 60) + 5));

function initials(name: string) {
  return name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/**
 * On a report page: who is being asked right now (with a countdown), or who is
 * coming. Refreshes itself while the screen is open; `onChanged` reloads the page
 * when the job moves on (e.g. someone accepts).
 */
export function DispatchCard({ jobId, jobStatus, landlordSide, onChanged }: { jobId: string; jobStatus: string; landlordSide: boolean; onChanged: () => void }) {
  const finding = jobStatus === 'dispatching' || jobStatus === 'no_tradesperson' || jobStatus === 'needs_category';
  if (DONE.includes(jobStatus)) return null;
  return finding ? (
    <Finding jobId={jobId} landlordSide={landlordSide} onChanged={onChanged} />
  ) : (
    <Coming jobId={jobId} />
  );
}

function Finding({ jobId, landlordSide, onChanged }: { jobId: string; landlordSide: boolean; onChanged: () => void }) {
  const q = useQuery(() => loadDispatch(jobId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<CategoryCode | null>(null);
  const ticking = useRef(false);
  const d = q.data;
  const left = useSecondsLeft(d?.offerExpiresAt ?? null);
  const lastStatus = useRef<string | null>(null);

  // Refresh every 3 seconds. When the countdown ends, move dispatch on.
  useInterval(() => {
    if (d?.jobStatus === 'dispatching' && d.offerExpiresAt && left === 0 && !ticking.current) {
      ticking.current = true;
      void tickDispatch(jobId)
        .catch(() => undefined)
        .finally(() => {
          ticking.current = false;
          q.reload();
        });
      return;
    }
    q.reload();
  }, 3000, d?.jobStatus === 'dispatching' || !d);

  // When the job moves on (accepted, or nobody free), let the page reload.
  const status = d?.jobStatus ?? null;
  useEffect(() => {
    const moved = status && lastStatus.current && lastStatus.current !== status;
    const notFinding = status && !['dispatching', 'no_tradesperson', 'needs_category'].includes(status);
    if (moved || notFinding) onChanged();
    if (status) lastStatus.current = status;
  }, [status, onChanged]);

  async function act(fn: () => Promise<void>) {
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

  if (!d) return null;

  if (d.jobStatus === 'needs_category') {
    return (
      <Card tone="attention" animate={false}>
        <AppText variant="bodyBold">Choose the type of work</AppText>
        {landlordSide ? (
          <>
            {error ? <Banner text={error} /> : null}
            <ChoiceChips
              label="Type of work"
              options={[...MAIN_CATEGORIES, ...MORE_CATEGORIES].filter((c) => c !== 'not_sure').map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))}
              value={category}
              onChange={setCategory}
            />
            <Button label="Find a tradesperson" loading={busy} onPress={() => (category ? void act(() => setJobCategory(jobId, category)) : setError('Choose the type of work.'))} />
          </>
        ) : (
          <AppText variant="small">Your landlord is choosing the right kind of tradesperson.</AppText>
        )}
      </Card>
    );
  }

  if (d.jobStatus === 'no_tradesperson') {
    return (
      <Card tone="attention" animate={false}>
        <AppText variant="bodyBold" accessibilityRole="alert">
          No verified tradesperson is free right now
        </AppText>
        <AppText variant="small">
          {d.askedSoFar > 0 ? `We asked ${d.askedSoFar} nearby. ` : 'Nobody suitable was available nearby. '}
          {landlordSide ? 'You can ask everyone again.' : 'Your landlord can ask again.'}
        </AppText>
        {error ? <Banner text={error} /> : null}
        {landlordSide ? <Button label="Try again" icon="refresh" loading={busy} onPress={() => void act(() => retryDispatch(jobId))} /> : null}
      </Card>
    );
  }

  const total = d.secondsPerOffer || 15;
  const mins = minutesFor(d.askedDistanceKm);
  return (
    <Card tone="tint" animate={false}>
      <View style={styles.row}>
        <View style={styles.avatar} accessibilityElementsHidden importantForAccessibility="no">
          <AppText variant="bodyBold" style={{ color: colors.white }}>
            {d.askedName ? initials(d.askedName) : '…'}
          </AppText>
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="bodyBold">{d.askedName ? `Alerting ${d.askedName}` : 'Finding a tradesperson…'}</AppText>
          <AppText variant="small">
            {d.askedName ? `Nearest available verified tradesperson${d.askedDistanceKm !== null ? ` · ${d.askedDistanceKm} km${mins ? ` · about ${mins} min` : ''}` : ''}` : 'Checking who is nearby and verified.'}
          </AppText>
        </View>
        {d.askedName ? (
          <AppText variant="h2" accessibilityLabel={`${left} seconds left to respond`} style={{ color: colors.teal }}>
            {left}s
          </AppText>
        ) : null}
      </View>
      {d.askedName ? (
        <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no">
          <View style={[styles.fill, { width: `${Math.min(100, (left / total) * 100)}%` }]} />
        </View>
      ) : null}
      <AppText variant="small">If they decline or don’t answer in time, the next closest is alerted.</AppText>
    </Card>
  );
}

function statusLine(t: Tradesperson) {
  if (t.arrivedAt) return 'Has arrived';
  if (t.onWayAt) return `On the way${t.etaMinutes ? ` · about ${t.etaMinutes} min` : ''}`;
  return `Accepted the job${t.etaMinutes ? ` · can arrive in about ${t.etaMinutes} min` : ''}`;
}

function Coming({ jobId }: { jobId: string }) {
  const openReviews = () => router.push({ pathname: '/reviews/job/[jobId]', params: { jobId } });
  const q = useQuery(() => loadTradesperson(jobId));
  const t = q.data;
  useInterval(q.reload, 15000, !t?.arrivedAt);
  if (!t) return null;
  return (
    <Card animate={false}>
      <View style={styles.row}>
        <View style={styles.avatar} accessibilityElementsHidden importantForAccessibility="no">
          <AppText variant="bodyBold" style={{ color: colors.white }}>
            {initials(t.name)}
          </AppText>
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="bodyBold">{t.name}</AppText>
          <AppText variant="small">
            {[t.business, t.rating !== null ? `★ ${t.rating.toFixed(1)} (${t.reviewCount})` : 'New on Beyond DIY', `${t.jobsDone} job${t.jobsDone === 1 ? '' : 's'}`].join(' · ')}
          </AppText>
        </View>
      </View>
      <AppText variant="bodyBold" accessibilityRole="alert" style={{ marginTop: 6 }}>
        {statusLine(t)}
      </AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
        {t.idChecked ? <Chip label="ID checked" tone="verified" /> : null}
        {t.badges.map((b) => (
          <Chip key={b} label={BADGE_LABELS[b] ?? b} tone="verified" />
        ))}
      </View>
      {t.reviewCount > 0 ? <LinkText label={`See reviews (${t.reviewCount})`} onPress={openReviews} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: 'hidden', marginVertical: 8 },
  fill: { height: 6, backgroundColor: colors.teal },
});
