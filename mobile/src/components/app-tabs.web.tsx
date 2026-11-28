import { TabList, Tabs, TabSlot, TabTrigger, type TabListProps, type TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, StyleSheet, View, type PressableProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * The tab bar in a browser, laid out like the phone's bottom bar so the web preview
 * looks like the app. (The phone version lives in `app-tabs.tsx`.) Keep the two files' tab lists in step.
 */
export default function AppTabs() {
  return (
    <Tabs style={styles.root}>
      <TabSlot style={styles.slot} />
      <TabList asChild>
        <TabBar>
          <TabTrigger name="index" href="/" asChild>
            <TabButton icon="home">Home</TabButton>
          </TabTrigger>
          <TabTrigger name="journal" href="/journal" asChild>
            <TabButton icon="journal">Journal</TabButton>
          </TabTrigger>
          <TabTrigger name="lists" href="/lists" asChild>
            <TabButton icon="lists">Lists</TabButton>
          </TabTrigger>
          <TabTrigger name="projects" href="/projects" asChild>
            <TabButton icon="projects">Projects</TabButton>
          </TabTrigger>
        </TabBar>
      </TabList>
    </Tabs>
  );
}

function TabBar(props: TabListProps) {
  const theme = useTheme();

  return (
    <View style={[styles.barOuter, { backgroundColor: theme.background, borderTopColor: theme.border }]}>
      <View {...props} style={styles.barInner} />
    </View>
  );
}

function TabButton({ children, isFocused, icon, ...props }: TabTriggerSlotProps & { icon: AppIconName }) {
  const theme = useTheme();

  return (
    <Pressable {...(props as PressableProps)} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      <View style={[styles.iconPill, isFocused && { backgroundColor: theme.accentSoft }]}>
        <AppIcon name={icon} size={22} color={isFocused ? 'accent' : 'textSecondary'} />
      </View>
      <ThemedText type={isFocused ? 'smallBold' : 'small'} themeColor={isFocused ? 'text' : 'textSecondary'}>
        {children}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  slot: {
    flex: 1,
  },
  barOuter: {
    borderTopWidth: 1,
    alignItems: 'center',
  },
  barInner: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingVertical: Spacing.two,
  },
  button: {
    flex: 1,
    alignItems: 'center',
    gap: Spacing.half,
  },
  pressed: {
    opacity: 0.7,
  },
  iconPill: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
    borderRadius: 999,
  },
});
