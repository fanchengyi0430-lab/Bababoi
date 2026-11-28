/** Shows the couple's space, the partner invitation, and a live summary of each part of the app. */
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { Card } from '@/components/ui/card';
import { IconBadge } from '@/components/ui/icon-badge';
import { IconButton } from '@/components/ui/icon-button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { PillarTint, Spacing, type AccentName } from '@/constants/theme';
import { removalAsksOf, todoState } from '@/features/todos/todos';
import { useTodos } from '@/features/todos/todos-provider';
import { useSession } from '@/lib/session';
import { countOf } from '@/lib/text';

type Summary = {
  icon: AppIconName;
  tint: AccentName;
  title: string;
  body: string;
  /** A second line that needs attention, shown in bold. */
  alert?: string;
  /** The tab it opens. */
  href: Href;
};

export default function HomeScreen() {
  const { status, userId, space, members } = useSession();
  const todos = useTodos();
  const partner = members.find((member) => member.id !== userId)?.displayName?.trim() || 'your partner';
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  const waitingForYou = todos.open.filter((todo) => todoState(todo, todos.meId) === 'waitingForYou').length;
  const latestFinished = todos.finished[0];
  // Finished to-dos your partner has asked to take out of the journal: that needs your say too.
  const removalsForYou = todos.finished.filter((todo) => removalAsksOf(todo, todos.meId).theirs).length;

  const summaries: Summary[] = [
    {
      icon: 'lists',
      tint: PillarTint.todos,
      title: 'To-dos',
      body: todos.loading
        ? 'Loading…'
        : todos.error
          ? 'Could not load the list.'
          : todos.open.length === 0
            ? 'Nothing on the list.'
            : `${todos.open.length} to do`,
      alert: waitingForYou > 0 ? `${waitingForYou} waiting for your tick` : undefined,
      href: '/lists',
    },
    {
      icon: 'journal',
      tint: PillarTint.journal,
      title: 'Journal',
      body: latestFinished
        ? `${countOf(todos.finished.length, 'to-do', 'to-dos')} finished together. Latest: ${latestFinished.title}`
        : 'Nothing yet. Finished to-dos land here.',
      alert: removalsForYou > 0 ? `${countOf(removalsForYou, 'removal', 'removals')} waiting for your answer` : undefined,
      href: '/journal',
    },
    {
      icon: 'projects',
      tint: PillarTint.projects,
      title: 'Projects',
      body: 'No projects yet.',
      href: '/projects',
    },
  ];

  return (
    <Screen inTabs>
      <View style={styles.header}>
        <View style={[styles.textGroup, styles.headerText]}>
          <ThemedText type="label" themeColor="textSecondary">{today}</ThemedText>
          <ThemedText type="title" numberOfLines={2}>{space?.name ?? 'Bababoi'}</ThemedText>
        </View>
        {/* Settings: rename the space or yourself, and sign out. */}
        <IconButton icon="settings" label="Settings" variant="soft" size={44} onPress={() => router.push('/settings')} />
      </View>
      {status === 'preview' && (
        <Notice>You are looking around. Nothing is saved until the app is connected and you sign in.</Notice>
      )}
      {status === 'ready' && space && members.length < 2 && (
        <Card>
          <ThemedText type="heading">Invite your partner</ThemedText>
          <ThemedText>Ask them to install Bababoi, create an account, and enter this code:</ThemedText>
          <ThemedText type="title" selectable style={styles.inviteCode}>{space.inviteCode}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            The code stops working once they have joined.
          </ThemedText>
        </Card>
      )}
      {members.length === 2 && (
        <ThemedText type="small" themeColor="textSecondary">You and {partner}</ThemedText>
      )}
      {summaries.map(({ icon, tint, title, body, alert, href }) => (
        <Pressable
          key={title}
          accessibilityRole="button"
          accessibilityLabel={`${title}. ${alert ? `${alert}. ` : ''}${body}`}
          onPress={() => router.navigate(href)}
          style={({ pressed }) => pressed && styles.pressed}>
          <Card style={styles.summary}>
            <IconBadge icon={icon} tint={tint} />
            <View style={[styles.textGroup, styles.summaryText]}>
              <ThemedText type="heading">{title}</ThemedText>
              {alert && <ThemedText type="smallBold" themeColor="accent">{alert}</ThemedText>}
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>{body}</ThemedText>
            </View>
            <AppIcon name="next" size={22} color="textSecondary" />
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
  },
  headerText: {
    flex: 1,
  },
  textGroup: {
    gap: Spacing.one,
  },
  inviteCode: {
    letterSpacing: 4,
  },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  summaryText: {
    flex: 1,
  },
  pressed: {
    opacity: 0.8,
  },
});
