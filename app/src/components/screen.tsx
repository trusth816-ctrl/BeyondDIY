import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Button, Title } from '@/components/ui';
import { colors, MIN_TOUCH, space } from '@/theme/tokens';

/** Standard screen: safe area, header (title, small subtitle, optional back), scrolling body. */
export function Screen({
  title,
  subtitle,
  back,
  children,
  footer,
  refreshing,
  onRefresh,
  headerRight,
  scroll = true,
}: {
  title: string;
  subtitle?: string;
  back?: boolean;
  children: ReactNode;
  footer?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  headerRight?: ReactNode;
  scroll?: boolean;
}) {
  const header = (
    <View style={styles.header}>
      {back ? (
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={8}
          style={styles.back}>
          <Ionicons name="chevron-back" size={18} color={colors.teal} />
          <AppText variant="bodyBold" style={{ color: colors.teal }}>
            Back
          </AppText>
        </Pressable>
      ) : null}
      <View style={styles.titleRow}>
        <View style={{ flex: 1 }}>
          <Title size={back ? 24 : 26}>{title}</Title>
          {subtitle ? <AppText variant="small">{subtitle}</AppText> : null}
        </View>
        {headerRight}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.teal} /> : undefined
            }>
            {header}
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.body, { flex: 1 }]}>
            {header}
            {children}
          </View>
        )}
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------- Loading, empty and error states
export function LoadingState({ label = 'Loading' }: { label?: string }) {
  return (
    <View style={styles.state} accessibilityLabel={label} accessibilityRole="progressbar">
      <ActivityIndicator color={colors.teal} size="large" />
      <AppText variant="small" style={{ marginTop: space.sm }}>
        {label}…
      </AppText>
    </View>
  );
}

export function EmptyState({
  icon = 'leaf-outline',
  title,
  message,
  actionLabel,
  onAction,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.state}>
      <View style={styles.stateIcon}>
        <Ionicons name={icon} size={28} color={colors.teal} />
      </View>
      <AppText variant="h2" center>
        {title}
      </AppText>
      <AppText variant="small" center style={{ marginTop: 4, maxWidth: 300 }}>
        {message}
      </AppText>
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} style={{ alignSelf: 'stretch' }} /> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.state} accessibilityRole="alert">
      <View style={[styles.stateIcon, { backgroundColor: colors.attentionTint }]}>
        <Ionicons name="cloud-offline-outline" size={28} color={colors.attention} />
      </View>
      <AppText variant="h2" center>
        Something went wrong
      </AppText>
      <AppText variant="small" center style={{ marginTop: 4, maxWidth: 300 }}>
        {message}
      </AppText>
      {onRetry ? <Button label="Try again" kind="secondary" onPress={onRetry} style={{ alignSelf: 'stretch' }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  header: { paddingTop: space.md, paddingBottom: 10 },
  back: { flexDirection: 'row', alignItems: 'center', minHeight: MIN_TOUCH, alignSelf: 'flex-start' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  // On a laptop browser, keep the page phone-width and centred instead of stretching edge to edge.
  body: { paddingHorizontal: space.xl, paddingBottom: 120, width: '100%', maxWidth: 640, alignSelf: 'center' },
  footer: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: space.xl, paddingBottom: space.xl, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: colors.line },
  state: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40, paddingHorizontal: space.lg },
  stateIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.tealTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.md,
  },
});
