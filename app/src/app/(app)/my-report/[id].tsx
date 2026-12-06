import { router, useLocalSearchParams } from 'expo-router';
import { Linking, View } from 'react-native';

import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Button, Card, Chip } from '@/components/ui';
import { CATEGORY_LABEL, loadMyConcernDetail } from '@/features/safety/api';
import { useQuery } from '@/hooks/use-query';
import { colors } from '@/theme/tokens';

const STEPS = [
  { key: 'open', title: 'Received', detail: 'Your report reached our team.' },
  { key: 'investigating', title: 'Being looked at', detail: 'Someone on our team is looking into it.' },
  { key: 'resolved', title: 'Resolved', detail: 'We’ve finished looking into it. Thank you for telling us.' },
] as const;

/** One of my reports: what I wrote and how far it has got. Staff notes stay private. */
export default function MyReport() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery(() => loadMyConcernDetail(id));

  if (q.loading && !q.data) {
    return (
      <Screen title="Your report" back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data) {
    return (
      <Screen title="Your report" back>
        <ErrorState message={q.error ?? 'Report not found.'} onRetry={q.error ? q.reload : undefined} />
      </Screen>
    );
  }
  const c = q.data;
  const reached = STEPS.findIndex((s) => s.key === c.status);

  return (
    <Screen title={CATEGORY_LABEL[c.category]} subtitle={`Sent ${new Date(c.createdAt).toLocaleString('en-GB')}`} back refreshing={q.loading} onRefresh={q.reload}>
      <Card animate={false}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <AppText variant="bodyBold" style={{ flex: 1 }}>
            {c.about ?? 'Not about a particular job'}
          </AppText>
          <Chip label={STEPS[Math.max(reached, 0)].title} tone={c.status === 'resolved' ? 'verified' : 'attention'} />
        </View>
        {c.jobCode ? <AppText variant="small">Job {c.jobCode}</AppText> : null}
        {c.feltUnsafe ? <AppText variant="small">You said you felt unsafe.</AppText> : null}
      </Card>

      {c.whoCame ? (
        <Card animate={false}>
          <AppText variant="bodyBold">Who came?</AppText>
          <AppText>
            {c.whoCame === 'asked'
              ? `We’ve asked the business who attended. They have until ${c.whoCameDueAt ? new Date(c.whoCameDueAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : 'soon'} to answer.`
              : c.whoCame === 'confirmed'
                ? 'The business confirmed it was someone on their verified team. Our team is still checking your report.'
                : c.whoCame === 'not_listed'
                  ? 'The business said it wasn’t someone on their verified team, so they’re paused while we look into it.'
                  : 'The business didn’t answer in time, so they’re paused until they do and our team has checked.'}
          </AppText>
        </Card>
      ) : null}

      {c.stillPaused ? (
        <Card tone="attention" animate={false}>
          <AppText variant="bodyBold">The tradesperson is paused</AppText>
          <AppText>They can’t get new jobs while we look into this.</AppText>
        </Card>
      ) : null}

      <Card animate={false}>
        {STEPS.map((s, i) => (
          <View key={s.key} style={{ flexDirection: 'row', gap: 10, marginBottom: 8 }}>
            <AppText style={{ color: i <= reached ? colors.teal : colors.muted }}>{i <= reached ? '●' : '○'}</AppText>
            <View style={{ flex: 1 }}>
              <AppText variant="bodyBold" style={i > reached ? { color: colors.muted } : undefined}>
                {s.title}
              </AppText>
              {i <= reached ? <AppText variant="small">{s.detail}</AppText> : null}
            </View>
          </View>
        ))}
      </Card>

      <Card animate={false}>
        <AppText variant="label">What you wrote</AppText>
        <AppText selectable>{c.details}</AppText>
        {c.photos > 0 ? <AppText variant="small">{c.photos} photo{c.photos === 1 ? '' : 's'} attached</AppText> : null}
      </Card>

      <AppText variant="small">We don’t tell the person you reported who sent it. If someone is in danger, call 999.</AppText>
      <Button label="Call 999" kind="danger" icon="call" onPress={() => void Linking.openURL('tel:999')} />
      <Button label="Report something else" kind="secondary" onPress={() => router.replace('/concern')} />
    </Screen>
  );
}
