import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ExpandableText } from '@/components/ui/expandable-text';
import { IconButton } from '@/components/ui/icon-button';
import { Notice } from '@/components/ui/notice';
import { TextField } from '@/components/ui/text-field';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { confirmThen } from '@/lib/confirm';
import { formatStamp } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';
import { capital } from '@/lib/text';

/** What a comment needs to have, whatever it is a comment on. */
export type ThreadComment = {
  id: string;
  body: string;
  created_by: string | null;
  created_at: string;
};

type CommentThreadProps<Comment extends ThreadComment> = {
  /** Oldest first. */
  comments: Comment[];
  /** The person using this phone: only they get a remove button on their own comments. */
  meId: string | null;
  /** "you", the partner's name, or null when nobody is recorded. */
  nameOf: (personId: string | null) => string | null;
  /** Saves a new comment; throws if it could not be saved. */
  onAdd: (body: string) => Promise<void>;
  onRemove: (comment: Comment) => Promise<void>;
  maxLength: number;
};

/**
 * A conversation: the comments so far (who and when), then a box for a new one. Either of you
 * can comment, and each can remove only their own.
 */
export function CommentThread<Comment extends ThreadComment>({
  comments,
  meId,
  nameOf,
  onAdd,
  onRemove,
  maxLength,
}: CommentThreadProps<Comment>) {
  const theme = useTheme();
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function send() {
    const body = draft.trim();
    if (!body || sending) {
      return;
    }
    setProblem(null);
    setSending(true);
    try {
      await onAdd(body);
      setDraft('');
    } catch (error) {
      setProblem(friendlyError(error));
    } finally {
      setSending(false);
    }
  }

  return (
    <View style={styles.thread}>
      {comments.map((comment) => (
        <View key={comment.id} style={[styles.comment, { backgroundColor: theme.backgroundInput, borderColor: theme.border }]}>
          <View style={styles.commentText}>
            <ThemedText type="small" themeColor="textSecondary">
              <ThemedText type="smallBold">{capital(nameOf(comment.created_by) ?? 'someone')}</ThemedText>
              {`  ·  ${formatStamp(comment.created_at)}`}
            </ThemedText>
            <ExpandableText text={comment.body} collapsedLines={6} />
          </View>
          {comment.created_by === meId && (
            <IconButton
              icon="close"
              label="Remove your comment"
              size={28}
              onPress={() =>
                confirmThen('Remove this comment?', 'It will be removed for both of you.', 'Remove', () => {
                  setProblem(null);
                  onRemove(comment).catch((error) => setProblem(friendlyError(error)));
                })
              }
            />
          )}
        </View>
      ))}

      {problem && <Notice tone="error">{problem}</Notice>}

      <View style={styles.writeRow}>
        <View style={styles.writeField}>
          <TextField
            label="New comment"
            hideLabel
            placeholder="Write a comment…"
            value={draft}
            onChangeText={setDraft}
            maxLength={maxLength}
            returnKeyType="send"
            submitBehavior="submit"
            onSubmitEditing={send}
          />
        </View>
        <IconButton icon="send" label="Send comment" variant="filled" size={46} onPress={send} loading={sending} disabled={!draft.trim()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  thread: {
    gap: Spacing.two,
  },
  comment: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: 1,
  },
  commentText: {
    flex: 1,
    gap: 2,
  },
  writeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  writeField: {
    flex: 1,
  },
});
