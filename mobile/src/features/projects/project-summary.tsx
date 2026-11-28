import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { ExpandableText } from '@/components/ui/expandable-text';
import { PillarTint, Spacing } from '@/constants/theme';
import { ProgressBar } from '@/features/projects/progress-bar';
import { amountLeft, formatAmount, isFinished, percentOf, type ProjectRow } from '@/features/projects/projects';
import { useProjects } from '@/features/projects/projects-provider';
import { useAccents } from '@/hooks/use-theme';
import { formatStamp } from '@/lib/dates';

/**
 * The top of a project's page: what is counted, where the number stands, the bar from start to
 * goal, and how far there is left to go.
 */
export function ProjectSummary({ project }: { project: ProjectRow }) {
  const { nameOf } = useProjects();
  const { strong } = useAccents()[PillarTint.projects];
  const percent = percentOf(project.progress);
  const left = amountLeft(project);
  const startedBy = nameOf(project.created_by);

  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <View style={styles.standing}>
          <ThemedText type="label" themeColor="textSecondary">
            {project.metric_name}
          </ThemedText>
          <ThemedText type="title" numberOfLines={1} adjustsFontSizeToFit>
            {formatAmount(project.current_value, project.unit)}
          </ThemedText>
        </View>
        <ThemedText type="subtitle" style={{ color: strong }}>
          {`${percent}%`}
        </ThemedText>
      </View>

      <ProgressBar progress={project.progress} label={project.name} height={18} tint={isFinished(project) ? 'mint' : PillarTint.projects} />

      <View style={styles.ends}>
        <ThemedText type="small" themeColor="textSecondary">
          {`Start  ${formatAmount(project.start_value, project.unit)}`}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {`Goal  ${formatAmount(project.target_value, project.unit)}`}
        </ThemedText>
      </View>

      <ThemedText type="smallBold">
        {left === 0 ? 'Goal reached!' : `${formatAmount(left, project.unit)} to go`}
      </ThemedText>

      {project.description.trim() !== '' && <ExpandableText text={project.description} themeColor="textSecondary" />}

      <ThemedText type="small" themeColor="textSecondary">
        {startedBy ? `Started by ${startedBy}  ·  ` : 'Started  ·  '}
        {formatStamp(project.created_at)}
      </ThemedText>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two + Spacing.one,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.three,
  },
  standing: {
    flex: 1,
    gap: Spacing.half,
  },
  ends: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
});
