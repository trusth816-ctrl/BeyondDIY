import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { StepProgress } from '@/components/form';
import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Card, Chip } from '@/components/ui';
import { AccountButton } from '@/features/shared-screens';
import { useQuery } from '@/hooks/use-query';
import { useAuth } from '@/lib/auth';
import { colors, MIN_TOUCH } from '@/theme/tokens';

import { loadMyTeam, loadMyVerification, STEP_INFO, type StepRow } from './api';

function statusChip(s: StepRow) {
  switch (s.status) {
    case 'verified':
      return <Chip label="Verified" tone="verified" />;
    case 'in_review':
      return <Chip label="In review" tone="attention" />;
    case 'rejected':
      return <Chip label="Needs changes" tone="attention" />;
    case 'expired':
      return <Chip label="Expired" tone="attention" />;
    default:
      return <Chip label={s.required ? 'Not started' : 'Optional'} tone="grey" />;
  }
}

function Row({ title, subtitle, chip, onPress, done }: { title: string; subtitle?: string; chip: React.ReactNode; onPress: () => void; done: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}. Open`}>
      <Card animate={false}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: MIN_TOUCH }}>
          <Ionicons name={done ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={done ? colors.verified : colors.inputBorder} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyBold">{title}</AppText>
            {subtitle ? <AppText variant="small">{subtitle}</AppText> : null}
          </View>
          {chip}
        </View>
      </Card>
    </Pressable>
  );
}

/** "Get verified": every step, its status, and what Beyond DIY said. Green is used ONLY for verified items. */
export function VerifyScreen() {
  const { profile } = useAuth();
  const isOwner = profile?.account_type === 'tradesperson';
  const q = useQuery(async () => {
    const [v, team] = await Promise.all([loadMyVerification(), isOwner ? loadMyTeam() : Promise.resolve([])]);
    return { ...v, team };
  });

  if (q.loading && !q.data) {
    return (
      <Screen title="Get verified" headerRight={<AccountButton />}>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data) {
    return (
      <Screen title="Get verified" headerRight={<AccountButton />}>
        <ErrorState message={q.error ?? 'We could not load your checklist.'} onRetry={q.reload} />
      </Screen>
    );
  }
  const { steps, accountStatus, team } = q.data;
  const required = steps.filter((s) => s.required);
  const done = required.filter((s) => s.status === 'verified').length;
  const verified = accountStatus === 'verified';

  return (
    <Screen
      title="Get verified"
      subtitle={`${done} of ${required.length} required steps complete`}
      headerRight={<AccountButton />}
      refreshing={q.loading}
      onRefresh={q.reload}>
      <StepProgress step={done} total={Math.max(required.length, 1)} />
      <Card tone={verified ? 'verified' : 'attention'} animate={false}>
        <AppText variant="bodyBold">{verified ? '✓ You’re verified and can receive jobs' : 'You can receive jobs once every required step is verified'}</AppText>
        <AppText variant="small">
          {verified
            ? done < required.length
              ? 'Demo accounts were verified before this checklist existed.'
              : 'If a document changes or expires, it goes back to review.'
            : 'Beyond DIY reviews each step. You can’t verify yourself.'}
        </AppText>
      </Card>

      {steps.map((s) => (
        <Row
          key={s.step}
          title={STEP_INFO[s.step].title}
          subtitle={s.status === 'rejected' && s.reviewNote ? `Needs changes: ${s.reviewNote}` : STEP_INFO[s.step].subtitle}
          chip={statusChip(s)}
          done={s.status === 'verified'}
          onPress={() => router.push({ pathname: '/verify/[step]', params: { step: s.step } })}
        />
      ))}

      {isOwner ? (
        <Row
          title="Workers who may attend"
          subtitle={team.length ? `${team.filter((t) => t.verified).length} verified of ${team.length}` : 'Optional: invite people who work with you'}
          chip={<Chip label="Optional" tone="grey" />}
          done={team.length > 0 && team.every((t) => t.verified)}
          onPress={() => router.push('/trade/team')}
        />
      ) : null}
    </Screen>
  );
}
