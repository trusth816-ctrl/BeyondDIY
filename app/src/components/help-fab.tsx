import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';

import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { colors } from '@/theme/tokens';

/**
 * Floating help button. Shown on signed-in screens only (it lives in the tab layouts),
 * never on sign-up, emergency or chat screens.
 */
export function HelpFab({ bottom = 84 }: { bottom?: number }) {
  const reduced = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(0.6));
  useEffect(() => {
    if (reduced) {
      scale.setValue(1);
      return;
    }
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, friction: 6 }).start();
  }, [reduced, scale]);

  return (
    <Animated.View style={[styles.wrap, { bottom, transform: [{ scale }] }]}>
      <Pressable
        onPress={() => router.push('/help')}
        accessibilityRole="button"
        accessibilityLabel="Help assistant"
        accessibilityHint="Opens the Beyond DIY help assistant"
        style={({ pressed }) => [styles.fab, pressed && { opacity: 0.85 }]}>
        <Ionicons name="chatbubble-ellipses-outline" size={24} color={colors.white} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', right: 20 },
  fab: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#14213d',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
