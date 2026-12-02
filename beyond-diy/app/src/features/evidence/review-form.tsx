import { useState } from 'react';

import { AppText, Banner, Button, Card, TextField } from '@/components/ui';
import { friendlyError } from '@/lib/errors';

import { leaveReview, type ReviewSubject } from './api';
import { StarPicker } from './stars';

/** One review: stars plus an optional comment. Shows "Thanks" once sent. */
export function ReviewForm({
  jobId,
  subject,
  title,
  hint,
  already,
  onDone,
}: {
  jobId: string;
  subject: ReviewSubject;
  title: string;
  hint: string;
  already: number | null;
  onDone: () => void;
}) {
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (already) {
    return (
      <Card tone="verified" animate={false}>
        <AppText variant="bodyBold">
          ✓ {title}: you gave {already} star{already === 1 ? '' : 's'}
        </AppText>
      </Card>
    );
  }

  async function send() {
    if (rating < 1) return setError('Choose 1 to 5 stars.');
    if (body.length > 1000) return setError('Keep it under 1000 characters.');
    setBusy(true);
    setError(null);
    try {
      await leaveReview(jobId, subject, rating, body);
      onDone();
    } catch (e) {
      setError(friendlyError(e, 'Your review was not sent. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card animate={false}>
      {error ? <Banner text={error} /> : null}
      <StarPicker label={title} value={rating} onChange={setRating} />
      <TextField label="Comment (optional)" value={body} onChangeText={setBody} multiline maxLength={1000} hint={hint} />
      <Button label="Submit review" onPress={() => void send()} loading={busy} />
    </Card>
  );
}
