/** Introduces shared projects and how the couple can track progress. */
import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { PillarTint } from '@/constants/theme';

export default function ProjectsScreen() {
  return (
    <Screen inTabs>
      <ThemedText type="title">Projects</ThemedText>
      <EmptyState
        icon="projects"
        tint={PillarTint.projects}
        title="Track what you build together"
        body="Each project gets a goal you define and a progress bar that fills as you post updates."
      />
    </Screen>
  );
}
