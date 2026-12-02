/** Form pieces used by the property wizard and edit screens. */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Chip, TextField, Toggle } from '@/components/ui';
import { maskDate, ukToIso } from '@/lib/dates';
import { colors, space } from '@/theme/tokens';

export function SectionTitle({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <View style={{ marginTop: space.lg, marginBottom: 4 }}>
      <AppText variant="h2" accessibilityRole="header">
        {children}
      </AppText>
      {hint ? <AppText variant="small">{hint}</AppText> : null}
    </View>
  );
}

export function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <AppText variant="label" style={{ marginTop: 6, marginBottom: 4 }}>
      {children}
    </AppText>
  );
}

/** Pick one option. */
export function ChoiceChips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      <FieldLabel>{label}</FieldLabel>
      <View style={styles.wrap}>
        {options.map((o) => (
          <Chip key={o.value} label={o.label} selected={value === o.value} onPress={() => onChange(o.value)} />
        ))}
      </View>
    </View>
  );
}

/** Pick several options. */
export function MultiChips<T extends string>({
  label,
  options,
  values,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  values: T[];
  onChange: (v: T[]) => void;
}) {
  return (
    <View accessibilityLabel={label}>
      <FieldLabel>{label}</FieldLabel>
      <View style={styles.wrap}>
        {options.map((o) => (
          <Chip
            key={o.value}
            label={o.label}
            selected={values.includes(o.value)}
            onPress={() => onChange(values.includes(o.value) ? values.filter((v) => v !== o.value) : [...values, o.value])}
          />
        ))}
      </View>
    </View>
  );
}

export function SwitchRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.switchRow}>
      <View style={{ flex: 1 }}>
        <AppText variant="bodyBold">{label}</AppText>
        {hint ? <AppText variant="small">{hint}</AppText> : null}
      </View>
      <Toggle value={value} onChange={onChange} label={label} />
    </View>
  );
}

/** Date typed as DD/MM/YYYY. Shows an error if it isn't a real date. */
export function DateField({
  label,
  value,
  onChange,
  showError,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  showError?: boolean;
  hint?: string;
}) {
  const bad = showError && value.length > 0 && !ukToIso(value);
  return (
    <TextField
      label={label}
      value={value}
      onChangeText={(v) => onChange(maskDate(v))}
      placeholder="DD / MM / YYYY"
      keyboardType="number-pad"
      maxLength={10}
      hint={hint}
      error={bad ? 'Use a real date, e.g. 01/12/2026.' : null}
    />
  );
}

/** Whole number field with limits. */
export function NumberField({
  label,
  value,
  onChange,
  max = 99,
  showError,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  max?: number;
  showError?: boolean;
}) {
  const n = Number(value);
  const bad = showError && value !== '' && (!Number.isInteger(n) || n < 0 || n > max);
  return (
    <TextField
      label={label}
      value={value}
      onChangeText={(v) => onChange(v.replace(/[^0-9]/g, '').slice(0, 3))}
      keyboardType="number-pad"
      maxLength={3}
      error={bad ? `Enter a number from 0 to ${max}.` : null}
    />
  );
}

/** Step header: "Step 2 of 5" with a progress bar. */
export function StepProgress({ step, total }: { step: number; total: number }) {
  return (
    <View
      style={styles.track}
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${step} of ${total}`}
      accessibilityValue={{ min: 0, max: total, now: step }}>
      <View style={[styles.fill, { width: `${(step / total) * 100}%` }]} />
    </View>
  );
}

export const toIntOrNull = (v: string): number | null => (v.trim() === '' ? null : Number(v));
export const toTextOrNull = (v: string): string | null => (v.trim() === '' ? null : v.trim());

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line },
  track: { height: 6, borderRadius: 9, backgroundColor: colors.line, overflow: 'hidden', marginBottom: space.md },
  fill: { height: '100%', backgroundColor: colors.teal },
});
