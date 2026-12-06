import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText, Banner, Button, Card } from '@/components/ui';
import { useInterval } from '@/hooks/use-interval';
import { useQuery } from '@/hooks/use-query';
import { Alert } from '@/lib/alert';
import { friendlyError } from '@/lib/errors';
import { colors } from '@/theme/tokens';
import { answerWhoCame, loadWhoCame, type TeamMember, type WhoCameRequest } from './api';

const NOT_LISTED = 'not_listed';

function timeLeft(due: string): string {
  const mins = Math.round((new Date(due).getTime() - Date.now()) / 60000);
  if (mins <= 0) return 'Overdue';
  return mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min left` : `${mins} min left`;
}

function OneRequest({ req, team, onDone }: { req: WhoCameRequest; team: TeamMember[]; onDone: (msg: string) => void }) {
  const [choice, setChoice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function send() {
    if (!choice) return setError('Choose who attended.');
    const notListed = choice === NOT_LISTED;
    const go = () => {
      setBusy(true);
      setError(null);
      answerWhoCame(req.concernId, notListed ? null : choice)
        .then((r) =>
          onDone(
            r === 'cleared'
              ? `✓ Thanks. Job ${req.jobCode ?? ''}: it was someone on your verified team, so you’re not paused. Our team may still contact you.`
              : `Job ${req.jobCode ?? ''}: your account is paused until our team has looked into it.`,
          ),
        )
        .catch((e: unknown) => setError(friendlyError(e, 'That wasn’t sent. Please try again.')))
        .finally(() => setBusy(false));
    };
    if (notListed) {
      Alert.alert(
        'Someone not on your team?',
        'Only people on your verified team may attend jobs. Your account will be paused until our team has looked into it.',
        [
          { text: 'Go back', style: 'cancel' },
          { text: 'Confirm', style: 'destructive', onPress: go },
        ],
      );
    } else go();
  }

  const options = [...team.map((t) => ({ id: t.id, label: t.isMe ? `Me (${t.name})` : t.name })), { id: NOT_LISTED, label: 'Someone not on this list' }];

  return (
    <Card tone="attention" animate={false}>
      <AppText variant="bodyBold">Who came to job {req.jobCode ?? ''}?</AppText>
      <AppText>The customer says the person who came wasn’t the one shown in the app. Tell us who attended.</AppText>
      <AppText variant="small" style={{ color: req.overdue ? colors.emergency : colors.attention }}>
        {req.overdue
          ? 'Overdue: your account is paused until you answer.'
          : `${timeLeft(req.dueAt)}. If you don’t answer in time, your account is paused.`}
      </AppText>
      {error ? <Banner text={error} /> : null}
      <View accessibilityRole="radiogroup" accessibilityLabel="Who attended" style={{ marginTop: 6 }}>
        {options.map((o) => {
          const on = choice === o.id;
          return (
            <Pressable
              key={o.id}
              onPress={() => setChoice(o.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={o.label}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingVertical: 10,
                paddingHorizontal: 10,
                marginBottom: 4,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: on ? colors.teal : colors.line,
                backgroundColor: on ? colors.tealTint : colors.surface,
              }}>
              <AppText style={{ color: on ? colors.teal : colors.muted }}>{on ? '●' : '○'}</AppText>
              <AppText variant={on ? 'bodyBold' : 'body'} style={{ flex: 1 }}>
                {o.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <Button label="Send answer" onPress={send} loading={busy} />
    </Card>
  );
}

/** Tradespeople: "Who came?" questions after a "someone not on the list" report. Shown at the top of Jobs. */
export function WhoCameCard() {
  const q = useQuery(loadWhoCame);
  useInterval(q.reload, 30000, true); // new questions appear without refreshing
  const [done, setDone] = useState<string | null>(null);
  return (
    <>
      {done ? <Banner tone={done.startsWith('✓') ? 'verified' : 'attention'} text={done} /> : null}
      {(q.data?.requests ?? []).map((r) => (
        <OneRequest
          key={r.concernId}
          req={r}
          team={q.data?.team ?? []}
          onDone={(msg) => {
            setDone(msg);
            q.reload();
          }}
        />
      ))}
    </>
  );
}
