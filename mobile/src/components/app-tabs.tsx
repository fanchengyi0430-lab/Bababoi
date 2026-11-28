import { NativeTabs } from 'expo-router/native-tabs';

import { iconSymbols } from '@/components/ui/app-icon';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

/**
 * The bottom tab bar on phones, drawn by the operating system.
 * (The browser version lives in `app-tabs.web.tsx`.) Keep the two files' tab lists in step.
 */
export default function AppTabs() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const colors = Colors[scheme];

  return (
    <NativeTabs
      backgroundColor={colors.background}
      indicatorColor={colors.accentSoft}
      iconColor={{ default: colors.textSecondary, selected: colors.accent }}
      labelStyle={{ default: { color: colors.textSecondary }, selected: { color: colors.text } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon md={iconSymbols('home').md} sf={iconSymbols('home').sf} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="journal">
        <NativeTabs.Trigger.Label>Journal</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon md={iconSymbols('journal').md} sf={iconSymbols('journal').sf} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="lists">
        <NativeTabs.Trigger.Label>Lists</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon md={iconSymbols('lists').md} sf={iconSymbols('lists').sf} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="projects">
        <NativeTabs.Trigger.Label>Projects</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon md={iconSymbols('projects').md} sf={iconSymbols('projects').sf} />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
