/**
 * Shows the couple's space, the partner invitation, what is pending between the two of you,
 * something you did before (for ideas), and a live summary of each part of the app.
 */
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
import { pageSummary } from '@/features/journal/journal';
import { useJournal } from '@/features/journal/journal-provider';
import { useFiled } from '@/features/journal/use-filed';
import { LookBackCard } from '@/features/look-back/look-back-card';
import { PendingCard } from '@/features/pending/pending-card';
import { percentOf } from '@/features/projects/projects';
import { useProjects } from '@/features/projects/projects-provider';
import { useTodos } from '@/features/todos/todos-provider';
import { formatDay, todayKey } from '@/lib/dates';
import { useSession } from '@/lib/session';

type Summary = {
  icon: AppIconName;
  tint: AccentName;
  title: string;
  body: string;
  /** The tab it opens. */
  href: Href;
};

export default function HomeScreen() {
  const { status, userId, space, members } = useSession();
  const todos = useTodos();
  const journal = useJournal();
  const projects = useProjects();
  const filed = useFiled();
  const partner = members.find((member) => member.id !== userId)?.displayName?.trim() || 'your partner';
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  // What is on today's page of the journal so far, and failing that, the latest day with a page.
  const todayPage = journal.dayOf(todayKey());
  const onTodayPage = pageSummary({
    entries: todayPage.entries.length,
    photos: todayPage.photos.length,
    notes: todayPage.notes,
    comments: todayPage.comments,
    todos: filed.todosOn(todayPage.date).length,
    projects: filed.projectsOn(todayPage.date).length,
  });
  const latestPage = [...journal.daysWithContent.slice(0, 1), ...filed.days].sort().at(-1);

  // The project touched most recently stands for the rest.
  const leading = projects.active[0]?.row;
  const underWay = projects.active.length;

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
      href: '/lists',
    },
    {
      icon: 'journal',
      tint: PillarTint.journal,
      title: 'Journal',
      body: journal.loading
        ? 'Loading…'
        : journal.error
          ? 'Could not load the journal.'
          : onTodayPage.length > 0
            ? `Today: ${onTodayPage.join(', ')}`
            : latestPage
              ? `Nothing on today's page yet. Latest page: ${formatDay(latestPage)}`
              : 'Nothing yet. Add a photo or a note to today.',
      href: '/journal',
    },
    {
      icon: 'projects',
      tint: PillarTint.projects,
      title: 'Projects',
      body: projects.loading
        ? 'Loading…'
        : projects.error
          ? 'Could not load the projects.'
          : leading
            ? `${underWay} under way  ·  ${leading.name} ${percentOf(leading.progress)}%`
            : projects.finished.length > 0
              ? `Nothing under way. ${projects.finished.length} finished together.`
              : 'No projects yet. Start one together.',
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
      {/* What takes both of you and is only half done: first, so it is not missed. */}
      <PendingCard />
      {/* For ideas: something you already did, picked at random. */}
      <LookBackCard />
      {summaries.map(({ icon, tint, title, body, href }) => (
        <Pressable
          key={title}
          accessibilityRole="button"
          accessibilityLabel={`${title}. ${body}`}
          onPress={() => router.navigate(href)}
          style={({ pressed }) => pressed && styles.pressed}>
          <Card style={styles.summary}>
            <IconBadge icon={icon} tint={tint} />
            <View style={[styles.textGroup, styles.summaryText]}>
              <ThemedText type="heading">{title}</ThemedText>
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
