import { useState } from 'react';
import { View } from 'react-native';

import { Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, Chip, LinkText, TextField } from '@/components/ui';
import { formatDate } from '@/features/data';
import { loadMyReviews, replyToReview, type MyReviewRow } from '@/features/evidence/api';
import { Stars } from '@/features/evidence/stars';
import { ListStates } from '@/features/lists';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/errors';
import { colors } from '@/theme/tokens';

function average(rows: MyReviewRow[]) {
  const visible = rows.filter((r) => r.status === 'visible');
  return visible.length ? visible.reduce((s, r) => s + r.rating, 0) / visible.length : null;
}

/** Reviews about me (or my business), with a right of reply. */
export default function MyReviews() {
  const q = useQuery(loadMyReviews);
  const [replying, setReplying] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const avg = q.data ? average(q.data) : null;

  async function sendReply(id: string) {
    if (!text.trim()) return setError('Write your reply first.');
    setBusy(true);
    setError(null);
    try {
      await replyToReview(id, text);
      setReplying(null);
      setText('');
      q.reload();
    } catch (e) {
      setError(friendlyError(e, 'Your reply was not sent. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Reviews about me" back refreshing={q.loading} onRefresh={q.reload}>
      {avg !== null ? (
        <Card tone="tint" animate={false}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <AppText variant="h1" style={{ color: colors.ink }}>
              {avg.toFixed(1)}
            </AppText>
            <Stars value={avg} />
          </View>
        </Card>
      ) : null}
      {error ? <Banner text={error} /> : null}
      <ListStates q={q} empty={{ title: 'No reviews yet', message: 'Reviews about you appear here after completed jobs.', icon: 'star-outline' }}>
        {(rows) =>
          rows.map((r) => (
            <Card key={r.id} tone={r.status === 'hidden' ? 'grey' : 'plain'} animate={false}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Stars value={r.rating} />
                {r.status === 'hidden' ? <Chip label="Removed" tone="grey" /> : null}
              </View>
              {r.body ? <AppText>{r.body}</AppText> : null}
              <AppText variant="small">
                {r.author} · {r.jobCode} · {formatDate(r.createdAt)}
              </AppText>
              {r.status === 'hidden' && r.moderationReason ? <AppText variant="small">Removed by our team: {r.moderationReason}</AppText> : null}
              {r.reply ? (
                <View style={{ borderLeftWidth: 3, borderLeftColor: colors.line, paddingLeft: 10, marginTop: 6 }}>
                  <AppText variant="small">Your reply: {r.reply}</AppText>
                </View>
              ) : replying === r.id ? (
                <>
                  <TextField label="Your reply" value={text} onChangeText={setText} maxLength={1000} multiline hint="Public, and you can reply once. Keep it polite and factual." />
                  <Button label="Send reply" loading={busy} onPress={() => void sendReply(r.id)} />
                  <Button label="Cancel" kind="secondary" onPress={() => setReplying(null)} />
                </>
              ) : r.status === 'visible' ? (
                <LinkText label="Reply" onPress={() => setReplying(r.id)} />
              ) : null}
            </Card>
          ))
        }
      </ListStates>
    </Screen>
  );
}
