/**
 * Core building blocks used on every screen. All of them:
 *  - follow the design tokens,
 *  - have screen-reader labels and roles,
 *  - keep touch targets at least 44 points,
 *  - respect "reduce motion".
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { colors, fonts, MIN_TOUCH, radius, space, type } from '@/theme/tokens';

// ---------------------------------------------------------------- Text
type TextVariant = keyof typeof type;
export function AppText({
  children,
  variant = 'body',
  style,
  center,
  ...rest
}: {
  children: ReactNode;
  variant?: TextVariant;
  style?: StyleProp<TextStyle>;
  center?: boolean;
  accessibilityRole?: 'header' | 'text' | 'alert';
  accessibilityLabel?: string;
  numberOfLines?: number;
  selectable?: boolean;
}) {
  return (
    <Text maxFontSizeMultiplier={1.8} style={[type[variant], center && { textAlign: 'center' }, style]} {...rest}>
      {children}
    </Text>
  );
}

export function Title({ children, size }: { children: ReactNode; size?: number }) {
  return (
    <AppText variant="h1" accessibilityRole="header" style={size ? { fontSize: size } : undefined}>
      {children}
    </AppText>
  );
}

// ---------------------------------------------------------------- Button
type ButtonKind = 'primary' | 'secondary' | 'locked' | 'danger';
export function Button({
  label,
  onPress,
  kind = 'primary',
  loading,
  disabled,
  icon,
  hint,
  style,
}: {
  label: string;
  onPress?: () => void;
  kind?: ButtonKind;
  loading?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  hint?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const inactive = disabled || loading || kind === 'locked';
  const bg =
    kind === 'primary' ? colors.teal : kind === 'secondary' ? colors.tealTint : kind === 'danger' ? colors.emergency : colors.inputBorder;
  const fg = kind === 'secondary' ? colors.teal : kind === 'locked' ? colors.slate : colors.white;
  return (
    <Pressable
      onPress={inactive ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled && kind !== 'locked' ? 0.55 : pressed ? 0.85 : 1 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={fg} accessibilityLabel="Please wait" />
      ) : (
        <View style={styles.buttonInner}>
          {icon ? <Ionicons name={icon} size={18} color={fg} accessibilityElementsHidden /> : null}
          <Text maxFontSizeMultiplier={1.6} style={[styles.buttonText, { color: fg }]}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export function LinkText({ label, onPress, hint }: { label: string; onPress: () => void; hint?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={label} accessibilityHint={hint} hitSlop={8} style={styles.link}>
      <Text maxFontSizeMultiplier={1.6} style={styles.linkText}>
        {label}
      </Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------- Card (slides up)
export function Card({
  children,
  style,
  tone = 'plain',
  animate = true,
  delay = 0,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: 'plain' | 'tint' | 'grey' | 'verified' | 'attention' | 'emergency' | 'outline';
  animate?: boolean;
  delay?: number;
}) {
  const reduced = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(animate ? 0 : 1));
  useEffect(() => {
    if (!animate) return;
    if (reduced) {
      progress.setValue(1);
      return;
    }
    Animated.timing(progress, { toValue: 1, duration: 500, delay, useNativeDriver: true }).start();
  }, [animate, reduced, delay, progress]);

  const toneStyle: ViewStyle =
    tone === 'tint'
      ? { backgroundColor: colors.tealTint, borderColor: colors.tealTint }
      : tone === 'grey'
        ? { backgroundColor: colors.greyChip, borderColor: colors.greyChip }
        : tone === 'verified'
          ? { backgroundColor: colors.verifiedTint, borderColor: colors.verified }
          : tone === 'attention'
            ? { backgroundColor: colors.attentionTint, borderColor: colors.attentionTint }
            : tone === 'emergency'
              ? { backgroundColor: colors.emergencyTint, borderColor: colors.emergency }
              : tone === 'outline'
                ? { borderColor: colors.teal }
                : {};
  return (
    <Animated.View
      style={[
        styles.card,
        toneStyle,
        {
          opacity: progress,
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
        },
        style,
      ]}>
      {children}
    </Animated.View>
  );
}

// ---------------------------------------------------------------- Chip
type ChipTone = 'teal' | 'grey' | 'verified' | 'attention' | 'emergency' | 'navy';
const chipColours: Record<ChipTone, { bg: string; fg: string }> = {
  teal: { bg: colors.tealTint, fg: colors.teal },
  grey: { bg: colors.greyChip, fg: colors.slate },
  verified: { bg: colors.verifiedTint, fg: colors.verified },
  attention: { bg: colors.attentionTint, fg: colors.attention },
  emergency: { bg: colors.emergencyTint, fg: colors.emergency },
  navy: { bg: colors.ink, fg: colors.white },
};
export function Chip({ label, tone = 'teal', onPress, selected }: { label: string; tone?: ChipTone; onPress?: () => void; selected?: boolean }) {
  const c = chipColours[selected === undefined ? tone : selected ? 'teal' : 'grey'];
  const body = (
    <View style={[styles.chip, { backgroundColor: c.bg }, onPress && styles.chipTouchable]}>
      <Text maxFontSizeMultiplier={1.6} style={[styles.chipText, { color: c.fg }]}>
        {selected ? '✓ ' : ''}
        {label}
      </Text>
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: !!selected }}
      accessibilityLabel={label}
      hitSlop={6}>
      {body}
    </Pressable>
  );
}

// ---------------------------------------------------------------- Text field
export function TextField({
  label,
  error,
  hint,
  secure,
  ...input
}: TextInputProps & { label: string; error?: string | null; hint?: string; secure?: boolean }) {
  const [hidden, setHidden] = useState(true);
  return (
    <View style={{ marginBottom: space.sm }}>
      <AppText variant="label" style={{ marginTop: 6, marginBottom: 3 }}>
        {label}
      </AppText>
      <View style={[styles.inputWrap, error ? { borderColor: colors.emergency } : null]}>
        <TextInput
          {...input}
          accessibilityLabel={label}
          accessibilityHint={hint}
          secureTextEntry={secure ? hidden : false}
          placeholderTextColor={colors.placeholder}
          maxFontSizeMultiplier={1.6}
          style={styles.input}
        />
        {secure ? (
          <Pressable
            onPress={() => setHidden((h) => !h)}
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
            style={styles.eye}>
            <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <AppText variant="small" style={{ color: colors.emergency, marginTop: 3 }} accessibilityRole="alert">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="small" style={{ marginTop: 3 }}>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- Checkbox and toggle
export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <Pressable
      onPress={() => onChange(!checked)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      style={styles.checkRow}>
      <View style={[styles.box, checked && styles.boxOn]}>
        {checked ? <Ionicons name="checkmark" size={16} color={colors.white} /> : null}
      </View>
      <AppText style={{ flex: 1 }}>{label}</AppText>
    </Pressable>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <Switch
      value={value}
      onValueChange={onChange}
      accessibilityLabel={label}
      trackColor={{ false: colors.inputBorder, true: colors.teal }}
      thumbColor={colors.white}
      ios_backgroundColor={colors.inputBorder}
    />
  );
}

// ---------------------------------------------------------------- Selectable option card
export function OptionCard({
  title,
  subtitle,
  selected,
  onPress,
}: {
  title: string;
  subtitle: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${title}. ${subtitle}`}
      style={[styles.option, selected && styles.optionOn]}>
      <Text maxFontSizeMultiplier={1.6} style={[type.bodyBold, selected && { color: colors.white }]}>
        {selected ? '✓ ' : ''}
        {title}
      </Text>
      <Text maxFontSizeMultiplier={1.6} style={[type.body, { color: selected ? colors.tealTint : colors.muted }]}>
        {subtitle}
      </Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------- Logo (placeholder mark from the design)
export function Logo({ size = 64 }: { size?: number }) {
  return (
    <View
      accessibilityLabel="Beyond DIY logo"
      accessibilityRole="image"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        backgroundColor: colors.teal,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text style={{ color: colors.white, fontFamily: fonts.title, fontSize: size * 0.47 }}>B</Text>
    </View>
  );
}

// ---------------------------------------------------------------- Banners
export function Banner({ text, tone = 'emergency' }: { text: string; tone?: 'emergency' | 'attention' | 'verified' | 'tint' }) {
  const fg = tone === 'emergency' ? colors.emergency : tone === 'attention' ? colors.attention : tone === 'verified' ? colors.verified : colors.teal;
  return (
    <Card tone={tone} animate={false} style={{ marginBottom: space.md }}>
      <AppText style={{ color: fg }} accessibilityRole="alert">
        {text}
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 50,
    borderRadius: radius.button,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.md,
  },
  buttonInner: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  buttonText: { fontFamily: fonts.bodyBold, fontSize: 15 },
  link: { minHeight: MIN_TOUCH, justifyContent: 'center', alignSelf: 'center' },
  linkText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.teal },
  card: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.card,
    padding: space.md,
    marginBottom: 10,
    backgroundColor: colors.surface,
  },
  chip: {
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 2,
    marginRight: 4,
    marginBottom: 4,
    alignSelf: 'flex-start',
  },
  chipTouchable: { paddingVertical: 10, paddingHorizontal: 14, minHeight: MIN_TOUCH, justifyContent: 'center' },
  chipText: { fontFamily: fonts.bodySemi, fontSize: 12 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radius.input,
    backgroundColor: colors.surface,
  },
  input: { flex: 1, minHeight: 48, paddingHorizontal: space.md, fontFamily: fonts.body, fontSize: 15, color: colors.ink },
  eye: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  checkRow: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 9, minHeight: MIN_TOUCH },
  box: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.placeholder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  option: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.card,
    padding: space.md,
    marginBottom: space.sm,
    minHeight: MIN_TOUCH,
  },
  optionOn: { backgroundColor: colors.teal, borderColor: colors.teal },
});
