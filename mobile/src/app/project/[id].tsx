/** One project's page: where its number stands, a box to post an update, the two "finished" ticks, and the stream of updates. */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { IconButton } from '@/components/ui/icon-button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { PhotoViewer, type ViewerPhoto } from '@/features/journal/photo-viewer';
import { NudgeButton } from '@/features/notifications/nudge-button';
import { ProjectForm } from '@/features/projects/project-form';
import { ProjectFinish, ProjectRemoval } from '@/features/projects/project-marks';
import { ProjectSummary } from '@/features/projects/project-summary';
import { isFinished } from '@/features/projects/projects';
import { useProjects, type Project } from '@/features/projects/projects-provider';
import { UpdateComposer } from '@/features/projects/update-composer';
import { UpdateItem } from '@/features/projects/update-item';
import { countOf } from '@/lib/text';

/** Back to wherever this page was opened from, or to the Projects tab if it was opened directly. */
function goBack() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/projects');
  }
}

export default function ProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const projects = useProjects();
  const project = typeof id === 'string' ? projects.projectOf(id) : null;

  if (!project) {
    return (
      <Screen>
        <View style={styles.header}>
          <IconButton icon="back" label="Back to the projects" variant="soft" size={44} onPress={goBack} />
          <ThemedText type="subtitle" style={styles.headerText}>
            Project
          </ThemedText>
        </View>
        {projects.loading ? (
          <ThemedText themeColor="textSecondary">Loading…</ThemedText>
        ) : (
          <Notice tone={projects.error ? 'error' : 'info'}>
            {projects.error ?? 'This project is not here any more. It may have been removed.'}
          </Notice>
        )}
      </Screen>
    );
  }

  // A fresh page per project, so a half-written update never carries over to another one.
  return <ProjectPage key={project.row.id} project={project} />;
}

function ProjectPage({ project }: { project: Project }) {
  const { edit, photoLink } = useProjects();
  const { row, updates, totals } = project;
  const [editing, setEditing] = useState(false);
  // The update whose photo is showing large, or null.
  const [viewing, setViewing] = useState<string | null>(null);

  const finished = isFinished(row);
  // Every photo of the project, oldest first, to swipe through its story.
  const photos: ViewerPhoto[] = [...updates].reverse().flatMap((update) =>
    update.photo_path
      ? [
          {
            id: update.id,
            storage_path: update.photo_path,
            width: null,
            height: null,
            taken_at: null,
            created_by: update.created_by,
            created_at: update.created_at,
          },
        ]
      : [],
  );

  return (
    <Screen>
      <View style={styles.header}>
        <IconButton icon="back" label="Back to the projects" variant="soft" size={44} onPress={goBack} />
        <View style={styles.headerText}>
          <ThemedText type="label" themeColor="textSecondary">
            {finished ? 'Finished project' : 'Project'}
          </ThemedText>
          <ThemedText type="subtitle" numberOfLines={2}>
            {row.name}
          </ThemedText>
        </View>
        {!editing && <NudgeButton what="project" id={row.id} about={row.name} size={40} />}
        {!editing && <IconButton icon="edit" label="Edit this project" size={40} onPress={() => setEditing(true)} />}
      </View>

      {editing ? (
        <Card>
          <ProjectForm
            project={row}
            modeLocked={updates.some((update) => update.value !== null)}
            saveLabel="Save"
            onSave={async (draft) => {
              await edit(row, draft);
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        </Card>
      ) : (
        <>
          <ProjectSummary project={row} />

          {!finished && <UpdateComposer project={row} />}

          <ProjectFinish project={row} />

          <View style={styles.section}>
            <ThemedText type="label" themeColor="textSecondary">
              {updates.length === 0 ? 'Updates' : countOf(updates.length, 'update', 'updates')}
            </ThemedText>
            {updates.length === 0 && (
              <ThemedText type="small" themeColor="textSecondary">
                Nothing posted yet. The first update moves the bar.
              </ThemedText>
            )}
            {updates.map((update) => (
              <UpdateItem
                key={update.id}
                project={row}
                update={update}
                totalAfter={totals[update.id]}
                onOpenPhoto={(opened) => setViewing(opened.id)}
              />
            ))}
          </View>

          <ProjectRemoval project={row} onRemoved={goBack} />
        </>
      )}

      <PhotoViewer photos={photos} photoId={viewing} onChange={setViewing} linkOf={(photo) => photoLink(photo.storage_path)} />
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
  section: {
    gap: Spacing.three,
  },
});
