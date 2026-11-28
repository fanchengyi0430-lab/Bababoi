import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { ExpandableText } from '@/components/ui/expandable-text';
import { IconButton } from '@/components/ui/icon-button';
import { Notice } from '@/components/ui/notice';
import { PillarTint, Radius, Spacing } from '@/constants/theme';
import { StoredPhoto } from '@/features/journal/photo-image';
import {
  canRemoveUpdate,
  formatAmount,
  updateHeadline,
  type ProjectRow,
  type ProjectUpdateRow,
} from '@/features/projects/projects';
import { useProjects } from '@/features/projects/projects-provider';
import { useAccents } from '@/hooks/use-theme';
import { confirmThen } from '@/lib/confirm';
import { formatStamp } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';
import { capital } from '@/lib/text';

type UpdateItemProps = {
  project: ProjectRow;
  update: ProjectUpdateRow;
  /** Where the project's number stood after this update. */
  totalAfter: number | undefined;
  /** Opens the update's photo large. */
  onOpenPhoto: (update: ProjectUpdateRow) => void;
};

/**
 * One update in a project's stream: who posted it and when, what it did to the number, its
 * words and its photo. The person who posted it can remove it.
 */
export function UpdateItem({ project, update, totalAfter, onOpenPhoto }: UpdateItemProps) {
  const { meId, nameOf, photoLink, removeUpdate } = useProjects();
  const { strong } = useAccents()[PillarTint.projects];
  const [problem, setProblem] = useState<string | null>(null);

  const headline = updateHeadline(project, update);
  const who = capital(nameOf(update.created_by) ?? 'someone');

  function remove() {
    confirmThen(
      'Remove this update?',
      headline ? 'The project’s number goes back to what it is without it. This cannot be undone.' : 'This cannot be undone.',
      'Remove',
      () => {
        setProblem(null);
        removeUpdate(update).catch((error) => setProblem(friendlyError(error)));
      },
    );
  }

  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.who}>
          {`${who}  ·  ${formatStamp(update.created_at)}`}
        </ThemedText>
        {canRemoveUpdate(update, meId) && <IconButton icon="bin" label="Remove this update" onPress={remove} size={32} />}
      </View>

      {headline && (
        <View style={styles.numbers}>
          <ThemedText type="heading" style={{ color: strong }}>
            {headline}
          </ThemedText>
          {/* In a project that adds up, also say what the addition came to. */}
          {project.update_mode === 'add' && totalAfter !== undefined && (
            <ThemedText type="small" themeColor="textSecondary">
              {`makes ${formatAmount(totalAfter, project.unit)}`}
            </ThemedText>
          )}
        </View>
      )}

      {update.note.trim() !== '' && <ExpandableText text={update.note} collapsedLines={4} />}

      {update.photo_path && (
        <Pressable
          accessibilityRole="imagebutton"
          accessibilityLabel="Open this update’s photo"
          onPress={() => onOpenPhoto(update)}
          style={({ pressed }) => [styles.photoBox, pressed && styles.pressed]}>
          <StoredPhoto link={photoLink(update.photo_path)} path={update.photo_path} tint={PillarTint.projects} style={styles.photo} />
        </Pressable>
      )}

      {problem && <Notice tone="error">{problem}</Notice>}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two,
    padding: Spacing.three + Spacing.one,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    minHeight: 32,
  },
  who: {
    flex: 1,
  },
  numbers: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: Spacing.two,
  },
  photoBox: {
    aspectRatio: 4 / 3,
    marginTop: Spacing.one,
  },
  photo: {
    flex: 1,
    borderRadius: Radius.small,
  },
  pressed: {
    opacity: 0.8,
  },
});
