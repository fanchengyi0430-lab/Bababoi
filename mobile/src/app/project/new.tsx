/** Starting a new project: its name, what you count, where you start and where you want to get to. */
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { IconButton } from '@/components/ui/icon-button';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { ProjectForm } from '@/features/projects/project-form';
import { useProjects } from '@/features/projects/projects-provider';

function goBack() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/projects');
  }
}

export default function NewProjectScreen() {
  const { add } = useProjects();

  return (
    <Screen>
      <View style={styles.header}>
        <IconButton icon="back" label="Back to the projects" variant="soft" size={44} onPress={goBack} />
        <ThemedText type="subtitle" style={styles.headerText}>
          New project
        </ThemedText>
      </View>

      <Card>
        <ProjectForm
          saveLabel="Start the project"
          onSave={async (draft) => {
            const project = await add(draft);
            // Straight to the new project's page, with this form gone from the way back.
            router.replace({ pathname: '/project/[id]', params: { id: project.id } });
          }}
          onCancel={goBack}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  headerText: {
    flex: 1,
    marginLeft: Spacing.one,
  },
});
