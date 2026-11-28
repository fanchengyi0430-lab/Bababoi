import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { ChipButton } from '@/components/ui/chip-button';
import { CommentsToggle } from '@/components/ui/comments-toggle';
import { IconButton } from '@/components/ui/icon-button';
import { Notice } from '@/components/ui/notice';
import { PillarTint, Radius, Spacing } from '@/constants/theme';
import { EntryNote } from '@/features/journal/entry-note';
import { EntryPhotos } from '@/features/journal/entry-photos';
import { entryRemovalAsksOf, heartsOf, JOURNAL_COMMENT_MAX_LENGTH } from '@/features/journal/journal';
import { useJournal, type JournalEntry } from '@/features/journal/journal-provider';
import { NudgeButton } from '@/features/notifications/nudge-button';
import { usePhotoAdding } from '@/features/journal/use-photo-adding';
import { TwoTicks } from '@/features/todos/two-ticks';
import { useAccents } from '@/hooks/use-theme';
import { confirmThen } from '@/lib/confirm';
import { formatStamp } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';
import { capital } from '@/lib/text';

/**
 * One journal entry, as a card: its photos, its note, the two hearts (one each: both on makes
 * it a favourite), and its comments. Removing it takes both of you, the same way.
 */
export function EntryCard({ entry }: { entry: JournalEntry }) {
  const journal = useJournal();
  const { meId, nameOf, partnerName, hasPartner, myTint, partnerTint } = journal;
  const { peach } = useAccents();
  const adding = usePhotoAdding();
  const [problem, setProblem] = useState<string | null>(null);

  const { row, photos, comments } = entry;
  const hearts = heartsOf(row, meId);
  const asks = entryRemovalAsksOf(row, meId);
  const removalAsked = asks.mine || asks.theirs;
  const addedBy = nameOf(row.created_by);
  const partner = capital(partnerName);

  /** Switches your own heart, and shows a plain sentence if that could not be saved. */
  function heart(on: boolean) {
    setProblem(null);
    journal.setFavourite(row, on).catch((error) => setProblem(friendlyError(error)));
  }

  /** Asks to remove this entry, or takes that back. */
  function askRemoval(remove: boolean) {
    setProblem(null);
    journal.setRemoval(row, remove).catch((error) => setProblem(friendlyError(error)));
  }

  /** Your request on top of your partner's removes the entry for good, so make sure first. */
  function agreeToRemove() {
    confirmThen(
      'Remove this entry for good?',
      'Its photos, note and comments go with it, for both of you. This cannot be undone.',
      'Remove',
      () => askRemoval(true),
    );
  }

  /** The line under the two hearts: where "favourite" stands, in words. */
  function favouriteCaption(): string {
    if (hearts.mine && hearts.theirs) {
      return `A favourite${stamp(row.favourite_agreed_at)}. You both picked it.`;
    }
    if (hearts.theirs) {
      return `${partner} picked this as a favourite${stamp(row.favourite_asked_at)}. Tap your heart if you agree.`;
    }
    if (!hasPartner) {
      return 'A favourite takes both your hearts. Invite your partner from Home.';
    }
    if (hearts.mine) {
      return `Your heart is on${stamp(row.favourite_asked_at)}. Waiting for ${partnerName} to tap theirs.`;
    }
    return 'Tap your heart to pick this entry as a favourite. It becomes one once you have both tapped.';
  }

  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.added}>
          {addedBy ? `Added by ${addedBy}  ·  ` : 'Added  ·  '}
          {formatStamp(row.created_at)}
        </ThemedText>
        <NudgeButton what="entry" id={row.id} about="this entry" />
        {/* Only your half of the asking: the entry stays until your partner agrees. */}
        {hasPartner && !removalAsked && (
          <IconButton icon="bin" label="Ask to remove this entry" onPress={() => askRemoval(true)} size={32} />
        )}
      </View>

      <EntryPhotos photos={photos} />

      {adding.progressText && (
        <ThemedText type="small" themeColor="textSecondary">
          {adding.progressText}
        </ThemedText>
      )}
      {adding.problem && <Notice tone="error">{adding.problem}</Notice>}

      <EntryNote
        entry={row}
        actions={
          <ChipButton
            title="Add photos"
            icon="addPhoto"
            tint={PillarTint.journal}
            variant="outline"
            onPress={() => adding.add((picked, onProgress) => journal.addPhotos(row, picked, onProgress))}
            loading={adding.busy}
          />
        }
      />

      <View style={styles.marks}>
        <TwoTicks
          kind="favourite"
          size="compact"
          me={{ label: 'You', tint: myTint, on: hearts.mine }}
          partner={{ label: partner, tint: partnerTint, on: hearts.theirs }}
          onToggleMine={() => heart(!hearts.mine)}
          about="this entry"
        />
        <ThemedText type="small" themeColor="textSecondary" style={styles.caption}>
          {favouriteCaption()}
        </ThemedText>
      </View>

      {removalAsked && (
        <View style={[styles.removal, { backgroundColor: peach.soft }]}>
          <ThemedText type="small" style={styles.caption}>
            {asks.theirs
              ? `${partner} would like to remove this entry${stamp(row.removal_asked_at)}. Tap your bin if you agree: it is then gone for good.`
              : `You asked to remove this entry${stamp(row.removal_asked_at)}. It goes once ${partnerName} agrees. Tap your bin to change your mind.`}
          </ThemedText>
          <TwoTicks
            kind="remove"
            size="compact"
            me={{ label: 'You', tint: myTint, on: asks.mine }}
            partner={{ label: partner, tint: partnerTint, on: asks.theirs }}
            // Yours on top of theirs removes it; otherwise it only switches your half.
            onToggleMine={asks.theirs ? agreeToRemove : () => askRemoval(!asks.mine)}
            about="this entry"
          />
        </View>
      )}

      {problem && <Notice tone="error">{problem}</Notice>}

      <CommentsToggle
        comments={comments}
        about="this entry"
        meId={meId}
        nameOf={nameOf}
        onAdd={(body) => journal.addComment(row, body)}
        onRemove={journal.removeComment}
        maxLength={JOURNAL_COMMENT_MAX_LENGTH}
      />
    </Card>
  );
}

/** " · Nov 27, 3:14 PM", or nothing when there is no time to show. */
function stamp(iso: string | null): string {
  return iso ? `  ·  ${formatStamp(iso)}` : '';
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
    padding: Spacing.three + Spacing.one,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    minHeight: 32,
  },
  added: {
    flex: 1,
  },
  marks: {
    gap: Spacing.two,
  },
  caption: {
    textAlign: 'center',
  },
  removal: {
    gap: Spacing.two,
    padding: Spacing.two + Spacing.one,
    borderRadius: Radius.medium,
  },
});
