import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ChipButton } from '@/components/ui/chip-button';
import { ExpandableText } from '@/components/ui/expandable-text';
import { Notice } from '@/components/ui/notice';
import { TextField } from '@/components/ui/text-field';
import { PillarTint, Radius, Spacing } from '@/constants/theme';
import { NOTE_MAX_LENGTH, NoteConflictError, type JournalEntryRow } from '@/features/journal/journal';
import { useJournal } from '@/features/journal/journal-provider';
import { useAccents } from '@/hooks/use-theme';
import { formatStamp } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';
import { capital } from '@/lib/text';

type EntryNoteProps = {
  entry: JournalEntryRow;
  /** Other buttons for the entry, shown in the same row as "Write a note" while the note is only being read. */
  actions?: ReactNode;
};

/**
 * An entry's note: one piece of writing the two of you share. Either of you can change it, and
 * it says who changed it last.
 *
 * If your partner saves the note while you are writing, nothing of theirs is overwritten
 * behind your back: you are shown their version and choose which one to keep.
 */
export function EntryNote({ entry, actions }: EntryNoteProps) {
  const { saveNote, nameOf, partnerName } = useJournal();
  const { soft } = useAccents().butter;

  const { body, revision } = entry;

  // The words being written, or null while the note is only being read.
  const [draft, setDraft] = useState<string | null>(null);
  // The saved version the draft started from.
  const [basedOn, setBasedOn] = useState(0);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // The note has been saved by someone else since the draft was started.
  const overtaken = draft !== null && revision !== basedOn;
  const lastEditor = capital(nameOf(entry.updated_by) ?? partnerName);

  function startWriting() {
    setDraft(body);
    setBasedOn(revision);
    setProblem(null);
  }

  async function save() {
    if (draft === null || saving) {
      return;
    }
    const words = draft.trim();
    if (words === body && !overtaken) {
      setDraft(null);
      return;
    }
    setProblem(null);
    setSaving(true);
    try {
      await saveNote(entry, words, basedOn);
      setDraft(null);
    } catch (error) {
      // A refused save needs no message of its own: the newer version arrives and is shown below.
      if (!(error instanceof NoteConflictError)) {
        setProblem(friendlyError(error));
      }
    } finally {
      setSaving(false);
    }
  }

  if (draft === null) {
    return (
      <>
        {body !== '' && (
          <View style={styles.reading}>
            <ExpandableText text={body} collapsedLines={8} />
            {/* Worth saying once the words have been changed, or were written by the other person. */}
            {(revision > 1 || entry.updated_by !== entry.created_by) && (
              <ThemedText type="small" themeColor="textSecondary">
                {`Last edited by ${nameOf(entry.updated_by) ?? 'someone'}  ·  ${formatStamp(entry.updated_at)}`}
              </ThemedText>
            )}
          </View>
        )}
        <View style={styles.buttons}>
          {actions}
          <ChipButton
            title={body === '' ? 'Write a note' : 'Edit note'}
            icon="edit"
            tint={PillarTint.journal}
            variant="outline"
            onPress={startWriting}
          />
        </View>
      </>
    );
  }

  return (
    <>
      <TextField
        label="The entry's note"
        hideLabel
        placeholder="What happened?"
        value={draft}
        onChangeText={setDraft}
        maxLength={NOTE_MAX_LENGTH}
        multiline
        autoFocus
        style={styles.writing}
      />

      {overtaken && (
        <View style={[styles.overtaken, { backgroundColor: soft }]}>
          <ThemedText type="smallBold">{`${lastEditor} changed this note while you were writing.`}</ThemedText>
          <ThemedText type="small">Nothing has been lost. Their version is:</ThemedText>
          <ExpandableText text={body === '' ? '(empty)' : body} collapsedLines={4} />
          <ThemedText type="small">
            Take theirs to start again from it, or keep yours: saving then replaces theirs with what is in the box.
          </ThemedText>
          <View style={styles.buttons}>
            <ChipButton
              title="Take theirs"
              tint="butter"
              onPress={() => {
                setDraft(body);
                setBasedOn(revision);
              }}
            />
            <ChipButton title="Keep mine" tint="butter" variant="outline" onPress={() => setBasedOn(revision)} />
          </View>
        </View>
      )}

      {problem && <Notice tone="error">{problem}</Notice>}

      <View style={styles.buttons}>
        <ChipButton title="Save" icon="tick" tint={PillarTint.journal} onPress={save} loading={saving} disabled={overtaken} />
        <ChipButton title="Cancel" tint={PillarTint.journal} variant="outline" onPress={() => setDraft(null)} disabled={saving} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  reading: {
    gap: Spacing.one + Spacing.half,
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
  overtaken: {
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Radius.medium,
  },
});
