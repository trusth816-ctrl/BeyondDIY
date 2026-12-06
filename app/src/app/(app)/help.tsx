import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ErrorState, LoadingState } from '@/components/screen';
import { AppText, Banner, Chip, Title } from '@/components/ui';
import { Alert } from '@/lib/alert';
import { Bubble, TypingIndicator } from '@/features/assistant/chat-ui';
import { deleteHistory, loadHistory, saveExchange, type ChatMessage } from '@/features/assistant/chat-store';
import { assistant, assistantMode } from '@/features/assistant/responders';
import { concernReply, detectEmergency, emergencyReply, MAX_MESSAGE_LENGTH } from '@/features/assistant/safety';
import { suggestionsFor } from '@/features/assistant/scripted';
import type { AssistantRole } from '@/features/assistant/types';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/errors';
import { colors, fonts, MIN_TOUCH, radius, space } from '@/theme/tokens';

/** Rebuild the buttons for saved emergency and concern answers. */
function withReplies(history: ChatMessage[]): ChatMessage[] {
  return history.map((m, i) => {
    if (m.role !== 'assistant') return m;
    const kind = m.savedKind;
    if (kind === 'emergency') {
      const asked = history[i - 1]?.role === 'user' ? history[i - 1].text : '';
      const e = detectEmergency(asked);
      return e ? { ...m, reply: emergencyReply(e) } : m;
    }
    if (kind === 'concern') return { ...m, reply: concernReply() };
    return m;
  });
}

let localId = 0;
const nextId = () => `local-${Date.now()}-${(localId += 1)}`;

/**
 * Help assistant. Opened from the floating button on every signed-in screen.
 * No floating button here. Emergency rules run before any answer.
 */
export default function Help() {
  const { profile } = useAuth();
  const reduced = useReducedMotion();
  const role = (profile?.account_type ?? 'tenant') as AssistantRole;
  const firstName = profile?.full_name.split(' ')[0] ?? '';

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [saveWarning, setSaveWarning] = useState(false);
  const listRef = useRef<FlatList<ChatMessage>>(null);

  async function load() {
    setLoading(true);
    setLoadError(null);
    try {
      setMessages(withReplies(await loadHistory()));
    } catch (e) {
      setLoadError(friendlyError(e, 'We could not load your chat. You can still ask a question.'));
    } finally {
      setLoading(false);
    }
  }

  // First load (state is only set when the data arrives).
  useEffect(() => {
    let active = true;
    loadHistory()
      .then((h) => {
        if (active) setMessages(withReplies(h));
      })
      .catch((e: unknown) => {
        if (active) setLoadError(friendlyError(e, 'We could not load your chat. You can still ask a question.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function send(text: string) {
    const question = text.trim().slice(0, MAX_MESSAGE_LENGTH);
    if (!question || thinking) return;
    setInput('');
    const mine: ChatMessage = { id: nextId(), role: 'user', text: question, createdAt: new Date().toISOString() };
    setMessages((m) => [...m, mine]);
    setThinking(true);

    // The last few lines of this chat help the AI with follow-up questions ("and how long does that take?").
    const history = messages.slice(-6).map((m) => ({ role: m.role, text: m.text }));
    const reply = await assistant.ask(question, { role, firstName, history });
    // Fixed answers are instant, so they appear after a short, natural pause. Emergencies and AI answers appear at once.
    if (reply.kind !== 'emergency' && reply.responder !== 'model' && !reduced) await new Promise((r) => setTimeout(r, 500));

    const by = reply.responder === 'model' ? 'model' : 'scripted';
    const theirs: ChatMessage = { id: nextId(), role: 'assistant', text: reply.text, reply, responder: by, createdAt: new Date().toISOString() };
    setMessages((m) => [...m, theirs]);
    setThinking(false);
    AccessibilityInfo.announceForAccessibility(reply.kind === 'emergency' ? `Possible emergency. ${reply.text}` : reply.text);

    const saved = await saveExchange(question, reply.text, reply.kind, by);
    setSaveWarning(!saved);
  }

  function confirmDelete() {
    if (!profile) return;
    Alert.alert('Delete this chat?', 'Your messages with the assistant will be deleted. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteHistory(profile.id);
            setMessages([]);
          } catch (e) {
            Alert.alert('Not deleted', friendlyError(e));
          }
        },
      },
    ]);
  }

  useEffect(() => {
    const t = setTimeout(() => listRef.current?.scrollToEnd({ animated: !reduced }), 50);
    return () => clearTimeout(t);
  }, [messages.length, thinking, reduced]);

  const greeting: ChatMessage = {
    id: 'greeting',
    role: 'assistant',
    text: `Hi${firstName ? ` ${firstName}` : ''}, I can help with repairs, using the app, jobs and payments. Ask me anything.`,
    createdAt: '',
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Title>Help</Title>
          <AppText variant="small">{assistantMode === 'model' ? 'Beyond DIY AI assistant' : 'Beyond DIY assistant'}</AppText>
        </View>
        {messages.length > 0 ? (
          <Pressable onPress={confirmDelete} accessibilityRole="button" accessibilityLabel="Delete this chat" style={styles.iconBtn}>
            <Ionicons name="trash-outline" size={22} color={colors.muted} />
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          accessibilityRole="button"
          accessibilityLabel="Close help"
          style={styles.iconBtn}>
          <Ionicons name="close" size={26} color={colors.ink} />
        </Pressable>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {loading ? (
          <LoadingState label="Opening chat" />
        ) : (
          <FlatList
            ref={listRef}
            data={[greeting, ...messages]}
            keyExtractor={(m) => m.id}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={loadError ? <ErrorState message={loadError} onRetry={() => void load()} /> : undefined}
            renderItem={({ item, index }) => (
              <View>
                <Bubble message={item} />
                {index === 0 && messages.length === 0 ? (
                  <View style={styles.suggestions}>
                    {suggestionsFor(role).map((s) => (
                      <Chip key={s} label={s} onPress={() => void send(s)} />
                    ))}
                  </View>
                ) : null}
              </View>
            )}
            ListFooterComponent={thinking ? <TypingIndicator /> : undefined}
          />
        )}

        {saveWarning ? <Banner tone="attention" text="This chat couldn’t be saved, but your answers are still shown." /> : null}

        <AppText variant="small" center style={styles.note}>
          {assistantMode === 'model'
            ? 'AI assistant, not a person. It can make mistakes. Don’t share personal details. For safety issues, use Report a concern.'
            : 'This is an automated assistant, not a person. For safety issues, use Report a concern.'}
        </AppText>
        <View style={styles.inputRow}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Type a message"
            placeholderTextColor={colors.placeholder}
            accessibilityLabel="Message to the assistant"
            multiline
            maxLength={MAX_MESSAGE_LENGTH}
            maxFontSizeMultiplier={1.6}
            style={styles.input}
            onSubmitEditing={() => void send(input)}
            blurOnSubmit
            returnKeyType="send"
          />
          <Pressable
            onPress={() => void send(input)}
            disabled={!input.trim() || thinking}
            accessibilityRole="button"
            accessibilityLabel="Send"
            accessibilityState={{ disabled: !input.trim() || thinking }}
            style={[styles.send, (!input.trim() || thinking) && { backgroundColor: colors.inputBorder }]}>
            <Ionicons name="send" size={20} color={colors.white} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.sm, gap: 4 },
  iconBtn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: space.xl, paddingBottom: space.lg },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: space.sm },
  note: { paddingHorizontal: space.xl, marginBottom: 6 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  input: {
    flex: 1,
    minHeight: 46,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radius.input,
    paddingHorizontal: space.md,
    paddingTop: 12,
    paddingBottom: 12,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
  },
  send: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
