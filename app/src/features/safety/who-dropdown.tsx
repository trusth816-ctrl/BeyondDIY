import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { colors, MIN_TOUCH, radius } from '@/theme/tokens';
import type { ConcernTarget } from './api';

export const NOT_ABOUT_A_JOB = 'none';

/** "Who is it about?" as a dropdown: your recent jobs' people, or "Not about a particular job". */
export function WhoDropdown({ targets, value, onChange }: { targets: ConcernTarget[]; value: string | null; onChange: (jobId: string) => void }) {
  const [open, setOpen] = useState(false);
  const chosen = targets.find((t) => t.jobId === value);
  const label = value === NOT_ABOUT_A_JOB ? 'Not about a particular job' : chosen ? chosen.title : 'Choose a name';
  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
  };

  return (
    <View style={{ marginBottom: 8 }}>
      <AppText variant="label" style={{ marginTop: 6, marginBottom: 4 }}>
        Who is it about?
      </AppText>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="combobox"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Who is it about? ${label}`}
        style={[styles.field, open && { borderColor: colors.teal }]}>
        <View style={{ flex: 1 }}>
          <AppText variant={chosen || value === NOT_ABOUT_A_JOB ? 'bodyBold' : 'body'} style={!chosen && value !== NOT_ABOUT_A_JOB ? { color: colors.placeholder } : undefined}>
            {label}
          </AppText>
          {chosen ? (
            <AppText variant="small">
              {chosen.jobCode} · {chosen.subtitle}
            </AppText>
          ) : null}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
      </Pressable>

      {open ? (
        <View style={styles.menu} accessibilityRole="menu">
          {targets.length === 0 ? (
            <AppText variant="small" style={{ padding: 12 }}>
              No jobs in the last 60 days.
            </AppText>
          ) : null}
          {targets.map((t) => (
            <Pressable
              key={t.jobId}
              onPress={() => pick(t.jobId)}
              accessibilityRole="menuitem"
              accessibilityLabel={`${t.title}, job ${t.jobCode}`}
              style={({ pressed }) => [styles.option, (pressed || t.jobId === value) && { backgroundColor: colors.tealTint }]}>
              <AppText variant="bodyBold">{t.title}</AppText>
              <AppText variant="small">
                {t.jobCode} · {t.subtitle} · {new Date(t.when).toLocaleDateString('en-GB')}
              </AppText>
            </Pressable>
          ))}
          <Pressable
            onPress={() => pick(NOT_ABOUT_A_JOB)}
            accessibilityRole="menuitem"
            accessibilityLabel="Not about a particular job"
            style={({ pressed }) => [styles.option, { borderBottomWidth: 0 }, (pressed || value === NOT_ABOUT_A_JOB) && { backgroundColor: colors.tealTint }]}>
            <AppText variant="bodyBold">Not about a particular job</AppText>
            <AppText variant="small">A message, a review, or someone else on Beyond DIY</AppText>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: MIN_TOUCH + 8,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.input,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
  },
  menu: { marginTop: 4, borderWidth: 1, borderColor: colors.line, borderRadius: radius.input, backgroundColor: colors.surface, overflow: 'hidden' },
  option: { paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line, minHeight: MIN_TOUCH },
});
