import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { ChipButton } from '@/components/ui/chip-button';
import { Notice } from '@/components/ui/notice';
import { TextField } from '@/components/ui/text-field';
import { PillarTint, Radius, Spacing } from '@/constants/theme';
import { type PreparedPhoto } from '@/features/journal/journal';
import { pickPhotos } from '@/features/journal/pick-photos';
import { NUMBER_KEYBOARD } from '@/features/projects/project-form';
import {
  formatAmount,
  goesDown,
  parseAmount,
  percentOf,
  progressBetween,
  UPDATE_NOTE_MAX_LENGTH,
  type ProjectRow,
} from '@/features/projects/projects';
import { useProjects } from '@/features/projects/projects-provider';
import { friendlyError } from '@/lib/errors';

/**
 * Where an update to a project is written: a number (how much to add or take off, or the new
 * total, depending on the project), a few words, and a photo. Any one of the three is enough.
 */
export function UpdateComposer({ project }: { project: ProjectRow }) {
  const { postUpdate } = useProjects();
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [picking, setPicking] = useState(false);
  const [posting, setPosting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const adds = project.update_mode === 'add';
  // In a project that comes down (weight, a time), the amount typed is taken off the number:
  // "0.5" means half a kilo less. It is kept as a change of −0.5.
  const takesOff = adds && goesDown(project);
  const unit = project.unit.trim();
  const typed = amount.trim() !== '';
  const number = parseAmount(amount);
  const value = number === null ? null : takesOff ? -number : number;
  const amountError = typed && value === null ? 'That is not a number.' : null;
  const says = (typed && value !== null) || note.trim() !== '' || photo !== null;

  // Where the number would stand with this update, to check before posting.
  const after = value === null ? null : adds ? Math.round((project.current_value + value) * 100) / 100 : value;
  const hint =
    after === null
      ? takesOff
        ? 'How much it came down. Leave it empty to post only words or a photo.'
        : adds
          ? 'How much to add. Leave it empty to post only words or a photo.'
          : 'Where the number stands now. Leave it empty to post only words or a photo.'
      : `That makes ${formatAmount(after, unit)}: ${percentOf(progressBetween(project.start_value, project.target_value, after))}% of the way.`;

  async function choosePhoto() {
    if (picking) {
      return;
    }
    setProblem(null);
    setPicking(true);
    try {
      const [picked] = await pickPhotos(1);
      if (picked) {
        setPhoto(picked);
      }
    } catch (error) {
      setProblem(friendlyError(error));
    } finally {
      setPicking(false);
    }
  }

  async function post() {
    if (posting || !says || amountError) {
      return;
    }
    setProblem(null);
    setPosting(true);
    try {
      await postUpdate(project, { note, value: typed ? value : null, photo });
      setAmount('');
      setNote('');
      setPhoto(null);
    } catch (error) {
      setProblem(friendlyError(error));
    } finally {
      setPosting(false);
    }
  }

  return (
    <Card style={styles.card}>
      <ThemedText type="heading">Add an update</ThemedText>

      <TextField
        label={`${takesOff ? 'Take off' : adds ? 'Add' : 'New total'}${unit ? ` (${unit})` : ''}`}
        placeholder={takesOff ? '1' : adds ? '+1' : `e.g. ${formatAmount(project.current_value, '')}`}
        value={amount}
        onChangeText={setAmount}
        keyboardType={NUMBER_KEYBOARD}
        maxLength={14}
        error={amountError}
        hint={hint}
      />

      <TextField
        label="A few words"
        hideLabel
        placeholder="A few words (optional)"
        value={note}
        onChangeText={setNote}
        maxLength={UPDATE_NOTE_MAX_LENGTH}
        multiline
        style={styles.note}
      />

      {photo && (
        <View style={styles.photoRow}>
          <Image source={{ uri: photo.uri }} contentFit="cover" accessibilityLabel="The photo you picked" style={styles.photo} />
          <ChipButton title="Take it off" icon="close" tint={PillarTint.projects} variant="outline" onPress={() => setPhoto(null)} disabled={posting} />
        </View>
      )}

      {problem && <Notice tone="error">{problem}</Notice>}

      <View style={styles.buttons}>
        <ChipButton title="Post" icon="send" tint={PillarTint.projects} onPress={post} loading={posting} disabled={!says || amountError !== null} />
        {!photo && (
          <ChipButton
            title="Add a photo"
            icon="addPhoto"
            tint={PillarTint.projects}
            variant="outline"
            onPress={choosePhoto}
            loading={picking}
            disabled={posting}
          />
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
  },
  // A box for a couple of lines, rather than the one-line pill.
  note: {
    minHeight: 72,
    paddingTop: 14,
    paddingBottom: 14,
    borderRadius: Radius.medium,
    textAlignVertical: 'top',
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  photo: {
    width: 72,
    height: 72,
    borderRadius: Radius.small,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
});
