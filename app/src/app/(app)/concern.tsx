import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { SectionTitle } from '@/components/form';
import { Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, Checkbox, Chip, TextField } from '@/components/ui';
import { PhotoStrip } from '@/features/issues/photo-strip';
import { pickPhotos } from '@/features/issues/pick-photos';
import type { PickedFile } from '@/features/property/api';
import { CATEGORY_LABEL, loadConcernTargets, loadMyConcerns, submitConcern, type ConcernCategory } from '@/features/safety/api';
import { NOT_ABOUT_A_JOB, WhoDropdown } from '@/features/safety/who-dropdown';
import { useQuery } from '@/hooks/use-query';
import { useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/errors';
import { colors } from '@/theme/tokens';

const ORDER: ConcernCategory[] = ['not_on_list', 'safety', 'behaviour', 'fraud', 'faulty_parts'];
const STATUS: Record<string, string> = { open: 'Received', investigating: 'Being looked at', resolved: 'Resolved' };

/** Report a concern about a job or a tradesperson. Goes to the Beyond DIY team. */
export default function Concern() {
  const { jobId } = useLocalSearchParams<{ jobId?: string }>();
  const { profile } = useAuth();
  const mine = useQuery(loadMyConcerns);
  const targets = useQuery(loadConcernTargets);
  // The job it's about: from the report page, or chosen below. 'none' = not about a particular job.
  const [chosen, setChosen] = useState<string | null>(null);
  const selectedJob = chosen === NOT_ABOUT_A_JOB ? null : (chosen ?? jobId ?? null);
  const isTradeSide = targets.data?.find((t) => t.jobId === selectedJob)?.side === 'trade';
  const [category, setCategory] = useState<ConcernCategory | null>(null);
  const [feltUnsafe, setFeltUnsafe] = useState(false);
  const [details, setDetails] = useState('');
  const [photos, setPhotos] = useState<PickedFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ id: string; photosFailed: number; paused: boolean; couldPause: boolean; asked: boolean } | null>(null);

  async function addPhotos() {
    const picked = await pickPhotos(6 - photos.length);
    setPhotos((p) => [...p, ...picked].slice(0, 6));
  }

  async function send() {
    if (!profile) return;
    if (chosen === null && !jobId) return setError('Choose who it’s about, or “Not about a particular job”.');
    if (!category) return setError('Choose what kind of concern it is.');
    if (details.trim().length < 10) return setError('Tell us what happened (at least 10 characters).');
    setBusy(true);
    setError(null);
    try {
      const r = await submitConcern({ myId: profile.id, category, jobId: selectedJob, details, feltUnsafe, photos });
      const list = await loadMyConcerns().catch(() => []);
      const couldPause = !!selectedJob && !isTradeSide && (category === 'not_on_list' || (category === 'safety' && feltUnsafe));
      const mineNow = list.find((c) => c.id === r.id);
      setSent({ id: r.id, photosFailed: r.photosFailed, paused: mineNow?.paused ?? false, couldPause, asked: mineNow?.whoCame === 'asked' });
      mine.reload();
    } catch (e) {
      setError(friendlyError(e, 'Your report wasn’t sent. Please try again, or call 999 if someone is in danger.'));
    } finally {
      setBusy(false);
    }
  }

  const call999 = (
    <Card tone="emergency" animate={false}>
      <AppText style={{ color: colors.emergency }} accessibilityRole="alert">
        In an emergency, or if you feel unsafe now, call 999.
      </AppText>
      <Button label="Call 999" kind="danger" icon="call" onPress={() => void Linking.openURL('tel:999')} />
    </Card>
  );

  if (sent) {
    return (
      <Screen title="Report sent" back>
        <Banner tone="verified" text="✓ Thank you. Our team will look at your report." />
        {sent.paused ? (
          <Card tone="attention" animate={false}>
            <AppText variant="bodyBold">The tradesperson is paused</AppText>
            <AppText>They won’t get any new jobs while our team looks into this. We aim to respond within 24 hours.</AppText>
          </Card>
        ) : sent.asked ? (
          <Card tone="attention" animate={false}>
            <AppText variant="bodyBold">We’ve asked the tradesperson who came</AppText>
            <AppText>
              They have 2 hours to tell us. If it wasn’t someone on their verified team, or they don’t answer, they’re paused. Until then, don’t let anyone in who isn’t the person shown.
            </AppText>
          </Card>
        ) : sent.couldPause ? (
          <Card animate={false}>
            <AppText variant="bodyBold">Sent to our urgent queue</AppText>
            <AppText>
              We couldn’t pause them automatically (for example, the visit was more than 7 days ago, or they’re already paused). Our team will look at it first.
            </AppText>
          </Card>
        ) : null}
        {sent.photosFailed > 0 ? <Banner tone="attention" text={`${sent.photosFailed} photo(s) couldn’t be added, but your report was sent.`} /> : null}
        {call999}
        <AppText>You can see its progress below. We won’t tell the person you reported who sent it.</AppText>
        <Button label="See your report" kind="secondary" onPress={() => router.replace({ pathname: '/my-report/[id]', params: { id: sent.id } })} />
        <Button label="Done" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen title="Report a concern" subtitle="This goes to our team" back>
      {call999}
      {error ? <Banner text={error} /> : null}
      <WhoDropdown targets={targets.data ?? []} value={chosen ?? jobId ?? null} onChange={setChosen} />
      {targets.data && targets.data.length === 0 ? (
        <AppText variant="small">You have no jobs from the last 60 days. You can still tell us what happened.</AppText>
      ) : null}

      <AppText variant="label" style={{ marginTop: 10, marginBottom: 4 }}>
        What kind of concern?
      </AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {ORDER.filter((c) => !(isTradeSide && c === 'not_on_list')).map((c) => (
          <Chip key={c} label={CATEGORY_LABEL[c]} selected={category === c} onPress={() => setCategory(c)} />
        ))}
      </View>
      {category === 'safety' ? (
        <Checkbox checked={feltUnsafe} onChange={setFeltUnsafe} label="I felt unsafe, was threatened, or there was inappropriate behaviour" />
      ) : null}
      <TextField label="What happened?" value={details} onChangeText={setDetails} multiline maxLength={2000} />
      <AppText variant="label" style={{ marginTop: 6, marginBottom: 4 }}>
        Photos (optional, up to 6)
      </AppText>
      <PhotoStrip
        items={photos.map((p, i) => ({ key: `${i}-${p.uri}`, uri: p.uri }))}
        onRemove={(k) => setPhotos((cur) => cur.filter((p, i) => `${i}-${p.uri}` !== k))}
        onAdd={() => void addPhotos()}
        max={6}
      />
      <AppText variant="small" style={{ marginBottom: 6 }}>
        {selectedJob && !isTradeSide
          ? 'If you felt unsafe or harassed, the tradesperson is paused straight away. If someone not on the list came, we ask the business who it was.'
          : 'Our team reads every report.'}
      </AppText>
      <Button label="Send report" icon="send" onPress={() => void send()} loading={busy} />
      <AppText variant="small" style={{ marginTop: 8 }}>
        Don’t let anyone in who isn’t the person shown on your job.
      </AppText>

      {(mine.data ?? []).length > 0 ? (
        <>
          <SectionTitle>Your reports</SectionTitle>
          {(mine.data ?? []).map((c) => (
            <Pressable
              key={c.id}
              onPress={() => router.push({ pathname: '/my-report/[id]', params: { id: c.id } })}
              accessibilityRole="button"
              accessibilityLabel={`${CATEGORY_LABEL[c.category]} report. Open`}
              style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
              <Card animate={false}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <AppText variant="bodyBold" style={{ flex: 1 }}>
                    {CATEGORY_LABEL[c.category]}
                    {c.jobCode ? ` · ${c.jobCode}` : ''}
                  </AppText>
                  <Chip label={STATUS[c.status] ?? c.status} tone={c.status === 'resolved' ? 'verified' : 'attention'} />
                </View>
                <AppText variant="small">
                  {c.about ? `${c.about} · ` : ''}
                  {new Date(c.createdAt).toLocaleDateString('en-GB')}
                  {c.paused ? ' · Tradesperson paused' : ''}
                </AppText>
              </Card>
            </Pressable>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
