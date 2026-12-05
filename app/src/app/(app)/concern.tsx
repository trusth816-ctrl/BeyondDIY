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
  const selectedJob = chosen === 'none' ? null : (chosen ?? jobId ?? null);
  const isTradeSide = targets.data?.find((t) => t.jobId === selectedJob)?.side === 'trade';
  const [category, setCategory] = useState<ConcernCategory | null>(null);
  const [feltUnsafe, setFeltUnsafe] = useState(false);
  const [details, setDetails] = useState('');
  const [photos, setPhotos] = useState<PickedFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ photosFailed: number } | null>(null);

  async function addPhotos() {
    const picked = await pickPhotos(6 - photos.length);
    setPhotos((p) => [...p, ...picked].slice(0, 6));
  }

  async function send() {
    if (!profile) return;
    if (chosen === null && !jobId && (targets.data ?? []).length > 0) return setError('Choose who it’s about, or “Not about a particular job”.');
    if (!category) return setError('Choose what kind of concern it is.');
    if (details.trim().length < 10) return setError('Tell us what happened (at least 10 characters).');
    setBusy(true);
    setError(null);
    try {
      const r = await submitConcern({ myId: profile.id, category, jobId: selectedJob, details, feltUnsafe, photos });
      setSent({ photosFailed: r.photosFailed });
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
        {sent.photosFailed > 0 ? <Banner tone="attention" text={`${sent.photosFailed} photo(s) couldn’t be added, but your report was sent.`} /> : null}
        {call999}
        <AppText>You can see its progress below. We won’t tell the person you reported who sent it.</AppText>
        <Button label="Done" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen title="Report a concern" subtitle="This goes to our team" back>
      {call999}
      {error ? <Banner text={error} /> : null}
      <SectionTitle hint="Your jobs from the last 60 days">Who is it about?</SectionTitle>
      {(targets.data ?? []).map((t) => {
        const on = selectedJob === t.jobId;
        return (
          <Pressable
            key={t.jobId}
            onPress={() => setChosen(t.jobId)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${t.title}, job ${t.jobCode}`}>
            <Card tone={on ? 'tint' : 'plain'} animate={false}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <AppText variant="bodyBold" style={{ flex: 1 }}>
                  {t.title}
                </AppText>
                {on ? <Chip label="Chosen" tone="navy" /> : null}
              </View>
              <AppText variant="small">
                {t.jobCode} · {t.subtitle} · {new Date(t.when).toLocaleDateString('en-GB')}
              </AppText>
            </Card>
          </Pressable>
        );
      })}
      {targets.data && targets.data.length === 0 ? (
        <AppText variant="small">You have no jobs from the last 60 days. You can still tell us what happened.</AppText>
      ) : null}
      <Pressable onPress={() => setChosen('none')} accessibilityRole="radio" accessibilityState={{ selected: chosen === 'none' }}>
        <Card tone={chosen === 'none' ? 'tint' : 'plain'} animate={false}>
          <AppText variant="bodyBold">Not about a particular job</AppText>
          <AppText variant="small">Something else on Beyond DIY: a message, a review, or a person.</AppText>
        </Card>
      </Pressable>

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
          ? 'If someone not on the list came, or you felt unsafe, the tradesperson is paused straight away while we look into it.'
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
            <Card key={c.id} animate={false}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <AppText variant="bodyBold" style={{ flex: 1 }}>
                  {CATEGORY_LABEL[c.category]}
                  {c.jobCode ? ` · ${c.jobCode}` : ''}
                </AppText>
                <Chip label={STATUS[c.status] ?? c.status} tone={c.status === 'resolved' ? 'verified' : 'attention'} />
              </View>
              <AppText variant="small">{new Date(c.createdAt).toLocaleDateString('en-GB')}</AppText>
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
