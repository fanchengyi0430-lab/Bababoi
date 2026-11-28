import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { ExpandableText } from '@/components/ui/expandable-text';
import { IconButton } from '@/components/ui/icon-button';
import { Notice } from '@/components/ui/notice';
import { TextField } from '@/components/ui/text-field';
import { Radius, Spacing } from '@/constants/theme';
import { COMMENT_MAX_LENGTH, type TodoRow } from '@/features/todos/todos';
import { useTodos } from '@/features/todos/todos-provider';
import { useTheme } from '@/hooks/use-theme';
import { confirmThen } from '@/lib/confirm';
import { formatStamp } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';
import { capital } from '@/lib/text';

/**
 * The conversation under a to-do. Closed, it is one line saying how many comments there are;
 * open, it lists them (who and when) with a box for a new one. Either of you can comment, and
 * each can remove only their own.
 */
export function TodoComments({ todo }: { todo: TodoRow }) {
  const theme = useTheme();
  const { commentsFor, meId, nameOf, addComment, removeComment } = useTodos();
  const comments = commentsFor(todo.id);

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const count = comments.length;
  const summary = count === 0 ? 'Comment' : count === 1 ? '1 comment' : `${count} comments`;

  async function send() {
    const body = draft.trim();
    if (!body || sending) {
      return;
    }
    setProblem(null);
    setSending(true);
    try {
      await addComment(todo, body);
      setDraft('');
    } catch (error) {
      setProblem(friendlyError(error));
    } finally {
      setSending(false);
    }
  }

  return (
    <View style={[styles.section, { borderTopColor: theme.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${summary} on ${todo.title}`}
        aria-expanded={open}
        onPress={() => setOpen((shown) => !shown)}
        hitSlop={6}
        style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}>
        <AppIcon name="comment" size={16} color="textSecondary" />
        <ThemedText type="smallBold" themeColor="textSecondary" style={styles.toggleText}>
          {summary}
        </ThemedText>
        <AppIcon name={open ? 'collapse' : 'expand'} size={20} color="textSecondary" />
      </Pressable>

      {open && (
        <>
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
                      removeComment(comment).catch((error) => setProblem(friendlyError(error)));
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
                maxLength={COMMENT_MAX_LENGTH}
                returnKeyType="send"
                submitBehavior="submit"
                onSubmitEditing={send}
              />
            </View>
            <IconButton icon="send" label="Send comment" variant="filled" size={46} onPress={send} loading={sending} disabled={!draft.trim()} />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.two,
    paddingTop: Spacing.two + Spacing.one,
    borderTopWidth: 1,
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + Spacing.half,
  },
  toggleText: {
    flex: 1,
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
  pressed: {
    opacity: 0.6,
  },
});
