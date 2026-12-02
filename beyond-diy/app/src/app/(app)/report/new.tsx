import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ChoiceChips, FieldLabel, StepProgress, SwitchRow } from '@/components/form';
import { EmptyState, ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, Checkbox, Chip, LinkText, TextField } from '@/components/ui';
import { detectEmergency } from '@/features/assistant/safety';
import { loadTenantHome } from '@/features/data';
import { loadManagedPlaces, submitReport, uploadIssuePhotos, type ReportPlace } from '@/features/issues/api';
import { EmergencyCard, EmergencyReminder } from '@/features/issues/emergency-card';
import { pickPhotos } from '@/features/issues/pick-photos';
import { PhotoStrip } from '@/features/issues/photo-strip';
import {
  CATEGORY_LABELS,
  descriptionError,
  MAIN_CATEGORIES,
  MAX_DESCRIPTION,
  MAX_PHOTOS,
  MORE_CATEGORIES,
  triage,
  type CategoryCode,
} from '@/features/issues/triage';
import type { PickedFile } from '@/features/property/api';
import { useQuery } from '@/hooks/use-query';
import { useAuth } from '@/lib/auth';
import { agreeVideoFix, loadVideoFixFee } from '@/features/video/api';
import { formatPence } from '@/lib/money';
import { friendlyError } from '@/lib/errors';

const WHOLE = '__whole__';

/** Report a problem: 1 what kind, 2 what's happening (+ photos), 3 our check, then send. */
export default function ReportNew() {
  const params = useLocalSearchParams<{ propertyId?: string }>();
  const { profile } = useAuth();
  const isTenant = profile?.account_type === 'tenant';

  const q = useQuery(async (): Promise<ReportPlace[]> => {
    if (!isTenant) return loadManagedPlaces();
    const home = await loadTenantHome();
    if (!home) return [];
    return [
      {
        propertyId: home.propertyId,
        label: home.address,
        rooms: home.roomId && home.roomName ? [{ id: home.roomId, name: home.roomName }] : [],
        fixedRoomId: home.roomId,
      },
    ];
  });

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [propertyId, setPropertyId] = useState<string | null>(params.propertyId ?? null);
  const [room, setRoom] = useState<string | null>(null);
  const [category, setCategory] = useState<CategoryCode | null>(null);
  const [showMore, setShowMore] = useState(false);
  const [description, setDescription] = useState('');
  const [flagged, setFlagged] = useState(false);
  const [photos, setPhotos] = useState<(PickedFile & { key: string })[]>([]);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [agreeFee, setAgreeFee] = useState(false);
  const videoFee = useQuery(loadVideoFixFee);
  const isOwner = profile?.account_type === 'owner' || profile?.account_type === 'homeowner';

  const places = q.data ?? [];
  const place = places.find((p) => p.propertyId === propertyId) ?? (places.length === 1 ? places[0] : undefined);
  const roomChoice = room ?? (place?.fixedRoomId ?? WHOLE);
  const liveEmergency = detectEmergency(description);
  const check = category ? triage(category, description, flagged) : null;
  const isEmergency = !!liveEmergency || flagged;

  if (q.loading && !q.data) {
    return (
      <Screen title="Report a problem" back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error) {
    return (
      <Screen title="Report a problem" back>
        <ErrorState message={q.error} onRetry={q.reload} />
      </Screen>
    );
  }
  if (places.length === 0) {
    return (
      <Screen title="Report a problem" back>
        <EmptyState
          icon="home-outline"
          title={isTenant ? 'Join your home first' : 'Add a property first'}
          message={isTenant ? 'Use the code from your landlord to join your home, then you can report problems.' : 'Problems are reported against a property.'}
        />
        <Button
          label={isTenant ? 'Enter my code' : 'Add a property'}
          onPress={() => router.replace(isTenant ? '/join-home' : '/property/new')}
        />
      </Screen>
    );
  }

  function next1() {
    setError(null);
    if (!place) return setError('Choose the property.');
    if (!category) return setError('Choose the kind of problem, or “Not sure”.');
    setStep(2);
  }

  function next2() {
    const err = descriptionError(description);
    if (err) return setError(err);
    setError(null);
    setStep(3);
  }

  async function addPhotos() {
    setPicking(true);
    try {
      const picked = await pickPhotos(MAX_PHOTOS - photos.length);
      setPhotos((cur) => [...cur, ...picked.map((p, i) => ({ ...p, key: `${Date.now()}-${i}` }))].slice(0, MAX_PHOTOS));
    } finally {
      setPicking(false);
    }
  }

  async function send() {
    if (!place || !check || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await submitReport({
        propertyId: place.propertyId,
        roomId: roomChoice === WHOLE ? null : roomChoice,
        category: check.category,
        description,
        flaggedEmergency: flagged,
      });
      if (result.isEmergency) {
        // Don't make anyone wait in an emergency: photos upload in the background.
        if (photos.length) void uploadIssuePhotos(result.issueId, photos);
        router.replace({ pathname: '/report/emergency', params: { issueId: result.issueId, kind: result.emergencyKind ?? '' } });
        return;
      }
      if (isOwner && agreeFee) await agreeVideoFix(result.issueId).catch(() => undefined);
      const failed = photos.length ? await uploadIssuePhotos(result.issueId, photos) : 0;
      router.replace({ pathname: '/issue/[id]', params: { id: result.issueId, sent: '1', photosFailed: String(failed) } });
    } catch (e) {
      setError(friendlyError(e, 'Your report was not sent. Check your connection and try again.'));
      setBusy(false);
    }
  }

  // ------------------------------------------------------------------ Step 1
  if (step === 1) {
    const roomOptions = place
      ? [
          { value: WHOLE, label: place.fixedRoomId ? 'Shared area' : 'Whole property' },
          ...place.rooms.map((r) => ({ value: r.id, label: place.fixedRoomId === r.id ? `My room (${r.name})` : r.name })),
        ]
      : [];
    return (
      <Screen title="What kind of problem?" subtitle={isTenant ? 'Step 1 of 3' : `Step 1 of 3 · As ${profile?.account_type === 'homeowner' ? 'homeowner' : 'landlord'}`} back>
        <StepProgress step={1} total={3} />
        {error ? <Banner text={error} /> : null}
        {!isTenant && places.length > 1 ? (
          <ChoiceChips label="Property" options={places.map((p) => ({ value: p.propertyId, label: p.label }))} value={place?.propertyId ?? null} onChange={(v) => { setPropertyId(v); setRoom(null); }} />
        ) : (
          <AppText variant="small">{place?.label}</AppText>
        )}
        {roomOptions.length > 1 ? <ChoiceChips label="Where is it?" options={roomOptions} value={roomChoice} onChange={setRoom} /> : null}
        <ChoiceChips
          label="Category"
          options={(showMore ? [...MAIN_CATEGORIES, ...MORE_CATEGORIES] : MAIN_CATEGORIES).map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))}
          value={category}
          onChange={setCategory}
        />
        {!showMore ? <LinkText label="More types (damp, drains, locks, appliances…)" onPress={() => setShowMore(true)} /> : null}
        <EmergencyReminder />
        <Button label="Next" onPress={next1} />
      </Screen>
    );
  }

  // ------------------------------------------------------------------ Step 2
  if (step === 2) {
    const remaining = MAX_DESCRIPTION - description.length;
    return (
      <Screen title="What is happening?" subtitle="Step 2 of 3" back>
        <StepProgress step={2} total={3} />
        {error ? <Banner text={error} /> : null}
        <TextField
          label="Describe the problem"
          value={description}
          onChangeText={setDescription}
          multiline
          maxLength={MAX_DESCRIPTION}
          placeholder="For example: water is dripping from the pipe under the kitchen sink and the cupboard floor is soaked."
          hint={remaining < 200 ? `${remaining} characters left` : 'Where it is, what you can see, and when it started.'}
          style={{ minHeight: 110, textAlignVertical: 'top' }}
        />
        {liveEmergency ? <EmergencyCard kind={liveEmergency} /> : null}
        <FieldLabel>Photos (optional, up to {MAX_PHOTOS})</FieldLabel>
        <PhotoStrip
          items={photos.map((p) => ({ key: p.key, uri: p.uri }))}
          onRemove={(k) => setPhotos((cur) => cur.filter((p) => p.key !== k))}
          onAdd={() => void addPhotos()}
          max={MAX_PHOTOS}
          busy={picking}
        />
        <SwitchRow
          label="This is an emergency"
          hint="Gas smell, fire or smoke, CO alarm, sparks, or water near electrics. It goes out straight away."
          value={flagged || !!liveEmergency}
          onChange={(v) => setFlagged(v)}
        />
        <Button label="Check my report" onPress={next2} />
        <Button label="Back" kind="secondary" onPress={() => { setError(null); setStep(1); }} />
      </Screen>
    );
  }

  // ------------------------------------------------------------------ Step 3
  if (!check) return null;
  const sendLabel = isEmergency ? 'Send emergency now' : isTenant ? 'Send to landlord' : 'Send for a tradesperson';
  return (
    <Screen title="We’ve checked your report" subtitle="Step 3 of 3" back>
      <StepProgress step={3} total={3} />
      {error ? <Banner text={error} /> : null}
      {isEmergency ? <EmergencyCard kind={check.emergencyKind} /> : null}
      <Card animate={false}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
          <Chip label={CATEGORY_LABELS[check.category]} />
          {isEmergency ? <Chip label="Emergency" tone="emergency" /> : check.urgent ? <Chip label="Urgent" tone="attention" /> : <Chip label="Routine" tone="grey" />}
          {photos.length ? <Chip label={`${photos.length} photo${photos.length === 1 ? '' : 's'}`} tone="grey" /> : null}
        </View>
        <AppText numberOfLines={4}>{description.trim()}</AppText>
        <AppText variant="small" style={{ marginTop: 6 }}>
          {isEmergency
            ? 'This goes out straight away. Emergencies skip approval.'
            : isTenant
              ? 'Your landlord approves the job before anyone is sent.'
              : 'We alert the nearest verified tradesperson. You accept or decline every price.'}
        </AppText>
      </Card>

      {check.suggestedCategory ? (
        <Card tone="tint" animate={false}>
          <AppText>
            This sounds like <AppText variant="bodyBold">{CATEGORY_LABELS[check.suggestedCategory]}</AppText>. Change it so the right tradesperson is sent?
          </AppText>
          <Button label={`Use ${CATEGORY_LABELS[check.suggestedCategory]}`} kind="secondary" onPress={() => setCategory(check.suggestedCategory)} />
        </Card>
      ) : null}

      {check.tips.length ? (
        <Card animate={false}>
          <AppText variant="bodyBold" accessibilityRole="header">
            Try this first, if it’s safe
          </AppText>
          {check.tips.map((t, i) => (
            <AppText key={t}>
              {i + 1}. {t}
            </AppText>
          ))}
        </Card>
      ) : null}
      {check.safetyLine ? <Banner tone="attention" text={check.safetyLine} /> : null}

      {isOwner && !isEmergency ? (
        <Card tone="outline" animate={false}>
          <AppText variant="bodyBold">Video call first</AppText>
          <AppText variant="small">The tradesperson checks the problem with you on a video call before any visit or price.</AppText>
          <Checkbox
            checked={agreeFee}
            onChange={setAgreeFee}
            label={`If it can be fixed on the call, I agree to pay ${formatPence(videoFee.data ?? 2500)} plus commission, only once the fix is confirmed.`}
          />
        </Card>
      ) : null}

      <AppText variant="small" style={{ marginTop: 6 }}>
        These checks are automatic rules, not a person. If something isn’t right, edit your report.
      </AppText>
      <Button label={sendLabel} kind={isEmergency ? 'danger' : 'primary'} icon="send" onPress={() => void send()} loading={busy} />
      <Button label="Edit report" kind="secondary" onPress={() => setStep(2)} disabled={busy} />
    </Screen>
  );
}
