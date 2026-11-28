import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { Card } from '@/components/ui/card';
import { PillarTint, Radius, Spacing } from '@/constants/theme';
import { ProgressBar } from '@/features/projects/progress-bar';
import {
  finishTicksOf,
  isFinished,
  percentOf,
  projectRemovalAsksOf,
  standingOf,
  updateHeadline,
} from '@/features/projects/projects';
import { useProjects, type Project } from '@/features/projects/projects-provider';
import { useAccents } from '@/hooks/use-theme';
import { formatStamp } from '@/lib/dates';
import { capital } from '@/lib/text';

/** Opens a project's own page. */
export function openProject(id: string) {
  router.push({ pathname: '/project/[id]', params: { id } });
}

/**
 * One project on the Projects tab: its name, where its number stands, its bar, and what
 * happened last. Tapping it opens the project's page.
 */
export function ProjectCard({ project }: { project: Project }) {
  const { meId, nameOf, partnerName } = useProjects();
  const accents = useAccents();
  const { row, updates } = project;
  const done = isFinished(row);
  const percent = percentOf(row.progress);
  const latest = updates[0];

  const ticks = finishTicksOf(row, meId);
  const asks = projectRemovalAsksOf(row, meId);
  // What is half done and waits for the other person, if anything.
  const waiting = asks.theirs
    ? `${capital(partnerName)} asked to remove it`
    : asks.mine
      ? 'You asked to remove it'
      : done
        ? null
        : ticks.theirs
          ? `${capital(partnerName)} ticked it as finished. Yours is next`
          : ticks.mine
            ? `Your "finished" tick is on`
            : null;

  /** "You: +3 sessions · Nov 27, 3:14 PM", or the start of the note when the update has no number. */
  function latestLine(): string {
    if (!latest) {
      return 'No updates yet';
    }
    const who = capital(nameOf(latest.created_by) ?? 'someone');
    const what = updateHeadline(row, latest) ?? (latest.note.trim() !== '' ? `“${latest.note.trim()}”` : 'a photo');
    return `${who}: ${what}  ·  ${formatStamp(latest.created_at)}`;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${row.name}. ${standingOf(row)}, ${percent} percent. Open`}
      onPress={() => openProject(row.id)}
      style={({ pressed }) => pressed && styles.pressed}>
      <Card style={styles.card}>
        <View style={styles.top}>
          <View style={styles.titles}>
            <ThemedText type="heading" numberOfLines={2}>
              {row.name}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {`${row.metric_name}  ·  ${standingOf(row)}`}
            </ThemedText>
          </View>
          <ThemedText type="subtitle" style={{ color: accents[PillarTint.projects].strong }}>
            {`${percent}%`}
          </ThemedText>
        </View>

        <ProgressBar progress={row.progress} label={row.name} tint={done ? 'mint' : PillarTint.projects} />

        <View style={styles.bottom}>
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.latest}>
            {done && row.finish_agreed_at ? `Finished together  ·  ${formatStamp(row.finish_agreed_at)}` : latestLine()}
          </ThemedText>
          <AppIcon name="next" size={20} color="textSecondary" />
        </View>

        {waiting && (
          <View style={[styles.waiting, { backgroundColor: accents.butter.soft }]}>
            <AppIcon name="waiting" size={14} tint={accents.butter.strong} />
            <ThemedText type="smallBold" numberOfLines={1} style={[styles.waitingText, { color: accents.butter.strong }]}>
              {waiting}
            </ThemedText>
          </View>
        )}
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two + Spacing.one,
    padding: Spacing.three + Spacing.one,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
  },
  titles: {
    flex: 1,
    gap: Spacing.half,
  },
  bottom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  latest: {
    flex: 1,
  },
  waitingText: {
    flexShrink: 1,
  },
  waiting: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + Spacing.half,
    paddingVertical: Spacing.one + Spacing.half,
    paddingHorizontal: Spacing.two + Spacing.one,
    borderRadius: Radius.pill,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  pressed: {
    opacity: 0.8,
  },
});
