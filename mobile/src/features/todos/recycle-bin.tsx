import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { Card } from '@/components/ui/card';
import { ChipButton } from '@/components/ui/chip-button';
import { Notice } from '@/components/ui/notice';
import { PillarTint, Spacing } from '@/constants/theme';
import { BIN_SIZE, type TodoRow } from '@/features/todos/todos';
import { useTodos } from '@/features/todos/todos-provider';
import { useTheme } from '@/hooks/use-theme';
import { formatDay, formatStamp } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';

type RecycleBinProps = {
  /** Which of the two bins: the to-do page's (to-dos that were not finished) or the journal's (finished ones). */
  place: 'todos' | 'journal';
};

/**
 * A page's recycle bin. Closed, it is one line saying how many to-dos are in it; open, it lists
 * them with a button to put each one back. Either of you can restore. It keeps the last four:
 * a fifth pushes the oldest out, and that one is then gone for good.
 */
export function RecycleBin({ place }: RecycleBinProps) {
  const theme = useTheme();
  const { todoBin, journalBin, nameOf, restore } = useTodos();
  const items = place === 'todos' ? todoBin : journalBin;

  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const count = items.length === 0 ? 'Empty' : `${items.length} of ${BIN_SIZE}`;

  function putBack(todo: TodoRow) {
    setProblem(null);
    restore(todo).catch((error) => setProblem(friendlyError(error)));
  }

  /** "Removed by you · Nov 27, 3:14 PM", and for a finished one the day it goes back to. */
  function about(todo: TodoRow): string {
    const when = todo.removed_at ? `  ·  ${formatStamp(todo.removed_at)}` : '';
    if (place === 'journal') {
      return `Removed together${when}${todo.journal_date ? `  ·  from ${formatDay(todo.journal_date)}` : ''}`;
    }
    return `Removed by ${nameOf(todo.removed_by) ?? 'someone'}${when}`;
  }

  return (
    <Card style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Recycle bin. ${count}`}
        aria-expanded={open}
        onPress={() => setOpen((shown) => !shown)}
        hitSlop={6}
        style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}>
        <AppIcon name="bin" size={18} color="textSecondary" />
        <ThemedText type="smallBold" themeColor="textSecondary" style={styles.toggleText}>
          {`Recycle bin  ·  ${count}`}
        </ThemedText>
        <AppIcon name={open ? 'collapse' : 'expand'} size={20} color="textSecondary" />
      </Pressable>

      {open && (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            {place === 'todos'
              ? `To-dos you remove wait here, and either of you can put them back. The bin keeps the last ${BIN_SIZE}: one more pushes the oldest out for good.`
              : `Finished to-dos you both agreed to remove wait here, and either of you can put them back on their day. The bin keeps the last ${BIN_SIZE}: one more pushes the oldest out for good.`}
          </ThemedText>

          {items.map((todo) => (
            <View key={todo.id} style={[styles.item, { borderTopColor: theme.border }]}>
              <View style={styles.itemText}>
                <ThemedText type="smallBold" numberOfLines={2}>
                  {todo.title}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {about(todo)}
                </ThemedText>
              </View>
              <ChipButton title="Restore" icon="restore" tint={PillarTint.todos} onPress={() => putBack(todo)} />
            </View>
          ))}

          {problem && <Notice tone="error">{problem}</Notice>}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two + Spacing.one,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three + Spacing.one,
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  toggleText: {
    flex: 1,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingTop: Spacing.two + Spacing.one,
    borderTopWidth: 1,
  },
  itemText: {
    flex: 1,
    gap: 2,
  },
  pressed: {
    opacity: 0.6,
  },
});
