import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router/js-tabs';
import { View } from 'react-native';

import { HelpFab } from '@/components/help-fab';
import { PausedBar } from '@/features/safety/paused-panel';
import { colors, fonts } from '@/theme/tokens';

export type TabDef = { name: string; title: string; icon: keyof typeof Ionicons.glyphMap };

/** The bottom tab bar used by every role, with the floating help button above it. */
export function RoleTabs({ tabs }: { tabs: TabDef[] }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <PausedBar />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.teal,
          tabBarInactiveTintColor: colors.muted,
          tabBarLabelStyle: { fontFamily: fonts.bodySemi, fontSize: 11 },
          tabBarStyle: { borderTopColor: colors.line, backgroundColor: colors.surface },
          tabBarAllowFontScaling: true,
        }}>
        {tabs.map((t) => (
          <Tabs.Screen
            key={t.name}
            name={t.name}
            options={{
              title: t.title,
              tabBarAccessibilityLabel: `${t.title} tab`,
              tabBarIcon: ({ color, size, focused }) => (
                <Ionicons name={focused ? t.icon : (`${t.icon}-outline` as keyof typeof Ionicons.glyphMap)} size={size} color={typeof color === 'string' ? color : colors.muted} />
              ),
            }}
          />
        ))}
      </Tabs>
      <HelpFab />
    </View>
  );
}
