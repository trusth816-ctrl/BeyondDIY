import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, LinkText, TextField } from '@/components/ui';
import { formatDate } from '@/features/data';
import { loadTradespersonReviews, reportReview } from '@/features/evidence/api';
import { Stars } from '@/features/evidence/stars';
import { loadTradesperson } from '@/features/jobs/api';
import { ListStates } from '@/features/lists';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/errors';
import { colors } from '@/theme/tokens';

/** The reviews of the tradesperson on a job, for the people who can see that job. */
export default function TradespersonReviews() {
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const person = useQuery(() => loadTradesperson(jobId));
  const q = useQuery(() => loadTradespersonReviews(jobId));
  const [reporting, setReporting] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'verified' | 'emergency'; text: string } | null>(null);
  const t = person.data;

  async function sendReport(id: string) {
    if (reason.trim().length < 5) return setMessage({ tone: 'emergency', text: 'Tell us briefly what’s wrong (at least 5 characters).' });
    setBusy(true);
    try {
      await reportReview(id, reason);
      setReporting(null);
      setReason('');
      setMessage({ tone: 'verified', text: '✓ Thanks. Our team will check this review.' });
    } catch (e) {
      setMessage({ tone: 'emergency', text: friendlyError(e, 'That didn’t send. Please try again.') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title={t ? t.name : 'Reviews'} subtitle={t?.business} back refreshing={q.loading} onRefresh={q.reload}>
      {t ? (
        <Card tone="tint" animate={false}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <AppText variant="h1" style={{ color: colors.ink }}>
              {t.rating !== null ? t.rating.toFixed(1) : '–'}
            </AppText>
            <View>
              <Stars value={t.rating ?? 0} />
              <AppText variant="small">
                {t.reviewCount} review{t.reviewCount === 1 ? '' : 's'} · {t.jobsDone} job{t.jobsDone === 1 ? '' : 's'} done
              </AppText>
            </View>
          </View>
        </Card>
      ) : null}
      {message ? <Banner tone={message.tone} text={message.text} /> : null}
      <ListStates q={q} empty={{ title: 'No reviews yet', message: 'Reviews appear here after completed, paid jobs.', icon: 'star-outline' }}>
        {(rows) =>
          rows.map((r) => (
            <Card key={r.id} animate={false}>
              <Stars value={r.rating} />
              {r.body ? <AppText>{r.body}</AppText> : null}
              <AppText variant="small">
                {r.author} · {formatDate(r.createdAt)}
              </AppText>
              {r.reply ? (
                <View style={{ borderLeftWidth: 3, borderLeftColor: colors.line, paddingLeft: 10, marginTop: 6 }}>
                  <AppText variant="small">Reply: {r.reply}</AppText>
                </View>
              ) : null}
              {reporting === r.id ? (
                <>
                  <TextField label="What’s wrong with this review?" value={reason} onChangeText={setReason} maxLength={500} multiline />
                  <Button label="Send to our team" kind="secondary" loading={busy} onPress={() => void sendReport(r.id)} />
                  <Button label="Cancel" kind="secondary" onPress={() => setReporting(null)} />
                </>
              ) : (
                <LinkText label="Report this review" onPress={() => setReporting(r.id)} />
              )}
            </Card>
          ))
        }
      </ListStates>
      <AppText variant="small">Only people who had a completed, paid job can review. Reviews that break the rules are removed.</AppText>
    </Screen>
  );
}
