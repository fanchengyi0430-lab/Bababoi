import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { ChipButton } from '@/components/ui/chip-button';
import { Notice } from '@/components/ui/notice';
import { TextField } from '@/components/ui/text-field';
import { PillarTint, Radius, Spacing } from '@/constants/theme';
import { NOTE_MAX_LENGTH, PHOTOS_AT_ONCE } from '@/features/journal/journal';
import { useJournal } from '@/features/journal/journal-provider';
import { usePhotoAdding } from '@/features/journal/use-photo-adding';
import { todayKey, type DateKey } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';

type NewEntryProps = {
  date: DateKey;
  /** The day has no entries yet. */
  first: boolean;
};

/**
 * Starts a new entry on a day, from photos or from a note. Each entry keeps its own set of
 * photos, so one day can hold several (the morning walk, the dinner) without mixing them up.
 */
export function NewEntry({ date, first }: NewEntryProps) {
  const { newEntryWithPhotos, newEntryWithNote } = useJournal();
  const adding = usePhotoAdding();
  // The words being written for a new entry, or null while nothing is being written.
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const prompt = date === todayKey() ? 'What happened today?' : 'What happened that day?';

  async function saveNote() {
    if (draft === null || saving) {
      return;
    }
    const words = draft.trim();
    if (words === '') {
      setDraft(null);
      return;
    }
    setProblem(null);
    setSaving(true);
    try {
      await newEntryWithNote(date, words);
      setDraft(null);
    } catch (error) {
      setProblem(friendlyError(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card style={styles.card}>
      <ThemedText type="heading">{first ? 'Start an entry' : 'Add another entry'}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {first
          ? `Nothing on this day yet. Add photos (up to ${PHOTOS_AT_ONCE} at a time) or write a note.`
          : 'Each entry keeps its own photos, note and comments, so different moments of the day stay apart.'}
      </ThemedText>

      {draft === null ? (
        <View style={styles.buttons}>
          <ChipButton
            title="Add photos"
            icon="addPhoto"
            tint={PillarTint.journal}
            onPress={() => adding.add((picked, onProgress) => newEntryWithPhotos(date, picked, onProgress))}
            loading={adding.busy}
          />
          <ChipButton title="Write a note" icon="edit" tint={PillarTint.journal} onPress={() => setDraft('')} disabled={adding.busy} />
        </View>
      ) : (
        <>
          <TextField
            label="The new entry's note"
            hideLabel
            placeholder={prompt}
            value={draft}
            onChangeText={setDraft}
            maxLength={NOTE_MAX_LENGTH}
            multiline
            autoFocus
            style={styles.writing}
          />
          <View style={styles.buttons}>
            <ChipButton title="Save" icon="tick" tint={PillarTint.journal} onPress={saveNote} loading={saving} />
            <ChipButton title="Cancel" tint={PillarTint.journal} variant="outline" onPress={() => setDraft(null)} disabled={saving} />
          </View>
        </>
      )}

      {adding.progressText && (
        <ThemedText type="small" themeColor="textSecondary">
          {adding.progressText}
        </ThemedText>
      )}
      {(adding.problem ?? problem) && <Notice tone="error">{adding.problem ?? problem}</Notice>}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  // A box for many lines, rather than the one-line pill.
  writing: {
    minHeight: 140,
    paddingTop: 14,
    paddingBottom: 14,
    borderRadius: Radius.medium,
    textAlignVertical: 'top',
  },
});
