import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { CommentThread, type ThreadComment } from '@/components/ui/comment-thread';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type CommentsToggleProps<Comment extends ThreadComment> = {
  /** Oldest first. */
  comments: Comment[];
  /** What the comments are on (a to-do's title, "this entry"), for screen readers. */
  about: string;
  meId: string | null;
  nameOf: (personId: string | null) => string | null;
  onAdd: (body: string) => Promise<void>;
  onRemove: (comment: Comment) => Promise<void>;
  maxLength: number;
};

/**
 * The conversation under something, at the foot of its card. Closed, it is one line saying how
 * many comments there are; open, it lists them (who and when) with a box for a new one. Either
 * of you can comment, and each can remove only their own.
 */
export function CommentsToggle<Comment extends ThreadComment>({ comments, about, ...thread }: CommentsToggleProps<Comment>) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);

  const count = comments.length;
  const summary = count === 0 ? 'Comment' : count === 1 ? '1 comment' : `${count} comments`;

  return (
    <View style={[styles.section, { borderTopColor: theme.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${summary} on ${about}`}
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

      {open && <CommentThread comments={comments} {...thread} />}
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
  pressed: {
    opacity: 0.6,
  },
});
