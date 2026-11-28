import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';

import { AppText } from '@/components/ui';
import { colors, MIN_TOUCH } from '@/theme/tokens';

const STAR = '#b45309';

/** 1–5 star picker. Works with VoiceOver/TalkBack as an adjustable control. */
export function StarPicker({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <View style={{ marginVertical: 6 }}>
      <AppText variant="label">{label}</AppText>
      <View
        style={{ flexDirection: 'row' }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min: 0, max: 5, now: value, text: value ? `${value} out of 5 stars` : 'Not rated' }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'increment') onChange(Math.min(5, value + 1));
          if (e.nativeEvent.actionName === 'decrement') onChange(Math.max(1, value - 1));
        }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} onPress={() => onChange(n)} style={{ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={n <= value ? 'star' : 'star-outline'} size={30} color={n <= value ? STAR : colors.inputBorder} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Read-only stars, e.g. "★★★★☆". */
export function Stars({ value }: { value: number }) {
  return (
    <View style={{ flexDirection: 'row' }} accessible accessibilityLabel={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Ionicons key={n} name={n <= Math.round(value) ? 'star' : 'star-outline'} size={16} color={n <= Math.round(value) ? STAR : colors.inputBorder} />
      ))}
    </View>
  );
}
