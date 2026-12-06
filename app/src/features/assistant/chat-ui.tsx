import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Linking, StyleSheet, Text, View } from 'react-native';

import { AppText, Button } from '@/components/ui';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { colors, fonts, radius, space } from '@/theme/tokens';

import type { ChatMessage } from './chat-store';
import type { ReplyAction } from './types';

function ActionButtons({ actions }: { actions: ReplyAction[] }) {
  return (
    <View style={{ marginTop: 4 }}>
      {actions.map((a) => (
        <Button
          key={a.label}
          label={a.label}
          kind={a.type === 'call' ? 'danger' : 'primary'}
          icon={a.type === 'call' ? 'call' : 'flag'}
          style={{ marginTop: 8 }}
          onPress={() => {
            if (a.type === 'call') void Linking.openURL(`tel:${a.number}`);
            else router.push(a.href as never);
          }}
        />
      ))}
    </View>
  );
}

/** One message. Emergencies are a red card (red is used ONLY for emergencies). */
export function Bubble({ message }: { message: ChatMessage }) {
  const reduced = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) progress.setValue(1);
    else Animated.timing(progress, { toValue: 1, duration: 300, useNativeDriver: true }).start();
  }, [reduced, progress]);
  const anim = {
    opacity: progress,
    transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
  };

  if (message.role === 'user') {
    return (
      <Animated.View style={[styles.me, anim]} accessible accessibilityLabel={`You said: ${message.text}`}>
        <Text maxFontSizeMultiplier={1.8} style={styles.meText}>
          {message.text}
        </Text>
      </Animated.View>
    );
  }

  const reply = message.reply;
  if (reply?.kind === 'emergency') {
    return (
      <Animated.View style={[styles.emergency, anim]} accessibilityRole="alert">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
          <Ionicons name="warning" size={20} color={colors.emergency} />
          <AppText variant="h2" style={{ color: colors.emergency }}>
            Possible emergency
          </AppText>
        </View>
        <AppText>{message.text}</AppText>
        {reply.actions ? <ActionButtons actions={reply.actions} /> : null}
      </Animated.View>
    );
  }

  const byAi = (reply?.responder ?? message.responder) === 'model';
  return (
    <Animated.View style={[styles.bot, anim]} accessible accessibilityLabel={`${byAi ? 'AI assistant' : 'Assistant'}: ${message.text}`}>
      {byAi ? (
        <View style={styles.aiTag}>
          <Ionicons name="sparkles" size={12} color={colors.teal} />
          <Text maxFontSizeMultiplier={1.4} style={styles.aiTagText}>AI answer · check important details</Text>
        </View>
      ) : null}
      <AppText>{message.text}</AppText>
      {reply?.actions ? <ActionButtons actions={reply.actions} /> : null}
    </Animated.View>
  );
}

/** "Assistant is typing" with three dots (no animation when Reduce Motion is on). */
export function TypingIndicator() {
  const reduced = useReducedMotion();
  const [pulse] = useState(() => new Animated.Value(0.3));
  useEffect(() => {
    if (reduced) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.3, duration: 500, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, pulse]);
  return (
    <View style={[styles.bot, { flexDirection: 'row', gap: 4, alignItems: 'center' }]} accessibilityLabel="Assistant is typing" accessibilityLiveRegion="polite">
      {[0, 1, 2].map((i) => (
        <Animated.View key={i} style={[styles.dot, { opacity: pulse }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  aiTag: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4 },
  aiTagText: { fontFamily: fonts.body, fontSize: 11, color: colors.teal, letterSpacing: 0.2 },
  me: {
    alignSelf: 'flex-end',
    maxWidth: '82%',
    backgroundColor: colors.teal,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: radius.card,
    borderBottomRightRadius: 4,
    marginBottom: space.sm,
  },
  meText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.white },
  bot: {
    alignSelf: 'flex-start',
    maxWidth: '82%',
    backgroundColor: colors.greyChip,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: radius.card,
    borderBottomLeftRadius: 4,
    marginBottom: space.sm,
  },
  emergency: {
    alignSelf: 'stretch',
    backgroundColor: colors.emergencyTint,
    borderColor: colors.emergency,
    borderWidth: 1,
    borderRadius: radius.card,
    padding: space.md,
    marginBottom: space.sm,
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.muted },
});
