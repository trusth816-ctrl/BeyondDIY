import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { colors, MIN_TOUCH, radius } from '@/theme/tokens';

type Item = { key: string; uri: string | null };

/** Photo thumbnails with an optional remove button and an "Add" tile. */
export function PhotoStrip({ items, onRemove, onAdd, max, busy }: { items: Item[]; onRemove?: (key: string) => void; onAdd?: () => void; max: number; busy?: boolean }) {
  return (
    <View style={styles.row}>
      {items.map((p, i) => (
        <View key={p.key} style={styles.tile}>
          {p.uri ? (
            <Image source={{ uri: p.uri }} style={styles.img} contentFit="cover" accessibilityLabel={`Photo ${i + 1}`} accessibilityIgnoresInvertColors />
          ) : (
            <View style={[styles.img, styles.missing]}>
              <AppText variant="small">Photo {i + 1}</AppText>
            </View>
          )}
          {onRemove ? (
            <Pressable
              onPress={() => onRemove(p.key)}
              style={styles.remove}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={`Remove photo ${i + 1}`}>
              <Ionicons name="close" size={16} color={colors.white} />
            </Pressable>
          ) : null}
        </View>
      ))}
      {onAdd && items.length < max ? (
        <Pressable
          onPress={onAdd}
          disabled={busy}
          style={[styles.tile, styles.add, busy && { opacity: 0.5 }]}
          accessibilityRole="button"
          accessibilityLabel={`Add photos, ${items.length} of ${max} added`}>
          <Ionicons name="add" size={26} color={colors.teal} />
          <AppText variant="small" style={{ color: colors.teal }}>
            {busy ? 'Adding…' : 'Add'}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const SIZE = 84;
const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginVertical: 8 },
  tile: { width: SIZE, height: SIZE, borderRadius: radius.input, overflow: 'hidden' },
  img: { width: SIZE, height: SIZE },
  missing: { backgroundColor: colors.tealTint, alignItems: 'center', justifyContent: 'center' },
  remove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(20,33,61,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  add: {
    minHeight: MIN_TOUCH,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
});
