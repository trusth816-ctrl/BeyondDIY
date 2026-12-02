import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { SectionTitle } from '@/components/form';
import { ErrorState, LoadingState } from '@/components/screen';
import { AppText, Card, Chip } from '@/components/ui';
import { formatDate } from '@/features/data';
import { useQuery } from '@/hooks/use-query';
import { formatPence } from '@/lib/money';

import { loadPropertyHistory } from './api';

/** Finished repairs at a property, with evidence and (owners only) what was paid. */
export function HistorySection({ propertyId }: { propertyId: string }) {
  const q = useQuery(() => loadPropertyHistory(propertyId));
  return (
    <>
      <SectionTitle hint="Finished jobs, with the evidence on file.">Repair history</SectionTitle>
      {q.loading && !q.data ? <LoadingState label="Loading history" /> : null}
      {q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : null}
      {q.data?.length === 0 ? <AppText variant="small">No finished repairs yet.</AppText> : null}
      {q.data?.map((h) => (
        <Pressable
          key={h.jobCode}
          onPress={() => router.push({ pathname: '/issue/[id]', params: { id: h.issueId } })}
          accessibilityRole="button"
          accessibilityLabel={`${h.category}, ${h.closedAt ? formatDate(h.closedAt) : ''}. Open`}>
          <Card animate={false}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <AppText variant="bodyBold" style={{ flex: 1 }}>
                {h.category}
              </AppText>
              {h.settled ? <Chip label="Ended early" tone="grey" /> : <Chip label="Done" tone="verified" />}
            </View>
            <AppText variant="small">
              {[h.closedAt ? formatDate(h.closedAt) : null, h.business, h.jobCode].filter(Boolean).join(' · ')}
            </AppText>
            <AppText variant="small">
              {[`${h.evidenceCount} evidence file${h.evidenceCount === 1 ? '' : 's'}`, h.hasCertificate ? 'certificate on file' : null, h.paidPence !== null ? `paid ${formatPence(h.paidPence)}` : null]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
          </Card>
        </Pressable>
      ))}
    </>
  );
}
