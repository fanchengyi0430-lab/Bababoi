/** The things you work towards together: each with a goal you set yourselves and a bar that fills as you post updates. */
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { FinishedShelf, type FinishedThing } from '@/components/ui/finished-shelf';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { PillarTint, Spacing } from '@/constants/theme';
import { ProjectCard } from '@/features/projects/project-card';
import { finishedDayOf, standingOf } from '@/features/projects/projects';
import { useProjects } from '@/features/projects/projects-provider';

export default function ProjectsScreen() {
  const { active, finished, loading, error } = useProjects();
  const none = active.length === 0 && finished.length === 0;

  // The finished ones, each with the journal day it is kept under.
  const shelf: FinishedThing[] = [];
  for (const { row } of finished) {
    const date = finishedDayOf(row);
    if (date) {
      shelf.push({ id: row.id, title: row.name, date, detail: standingOf(row) });
    }
  }

  const summary = loading
    ? 'Loading…'
    : none
      ? 'Nothing under way'
      : [
          active.length > 0 ? `${active.length} under way` : null,
          finished.length > 0 ? `${finished.length} finished together` : null,
        ]
          .filter(Boolean)
          .join('  ·  ');

  return (
    <Screen inTabs>
      <View style={styles.header}>
        <ThemedText type="title">Projects</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {summary}
        </ThemedText>
      </View>

      <Button title="Start a project" onPress={() => router.push('/project/new')} />

      {error && <Notice tone="error">{error}</Notice>}

      {!loading && !error && none && (
        <Card>
          <EmptyState
            icon="projects"
            tint={PillarTint.projects}
            title="Track what you build together"
            body="Give a project a goal you set yourselves (40 gym sessions, $3,000 saved, 80 kg down to 70) and watch its bar fill as you post updates."
          />
        </Card>
      )}

      {active.map((project) => (
        <ProjectCard key={project.row.id} project={project} />
      ))}

      {!loading && !error && !none && active.length === 0 && (
        <ThemedText themeColor="textSecondary" style={styles.footnote}>
          Nothing under way right now. Start the next one whenever you like.
        </ThemedText>
      )}

      {!none && (
        <ThemedText type="small" themeColor="textSecondary" style={styles.footnote}>
          A project is finished once you have both ticked it. It then moves to the Journal, under that day. It is removed only
          when you both ask.
        </ThemedText>
      )}

      {!loading && !error && <FinishedShelf items={shelf} one="project" many="projects" tint={PillarTint.projects} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: Spacing.one,
  },
  footnote: {
    textAlign: 'center',
    paddingHorizontal: Spacing.three,
  },
});
