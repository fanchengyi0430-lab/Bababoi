/** The things you work towards together: each with a goal you set yourselves and a bar that fills as you post updates. */
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { PillarTint, Spacing } from '@/constants/theme';
import { ProjectCard } from '@/features/projects/project-card';
import { useProjects } from '@/features/projects/projects-provider';
import { countOf } from '@/lib/text';

export default function ProjectsScreen() {
  const { active, finished, loading, error } = useProjects();
  const none = active.length === 0 && finished.length === 0;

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

      {finished.length > 0 && (
        <View style={styles.section}>
          <ThemedText type="label" themeColor="textSecondary">
            {`Finished together  ·  ${countOf(finished.length, 'project', 'projects')}`}
          </ThemedText>
          {finished.map((project) => (
            <ProjectCard key={project.row.id} project={project} />
          ))}
        </View>
      )}

      {!none && (
        <ThemedText type="small" themeColor="textSecondary" style={styles.footnote}>
          A project is finished once you have both ticked it, and removed only when you both ask.
        </ThemedText>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: Spacing.one,
  },
  section: {
    gap: Spacing.three,
  },
  footnote: {
    textAlign: 'center',
    paddingHorizontal: Spacing.three,
  },
});
