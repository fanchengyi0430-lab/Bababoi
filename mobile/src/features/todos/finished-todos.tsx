import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { TodoItem } from '@/features/todos/todo-item';
import { type TodoRow } from '@/features/todos/todos';
import { useTodos } from '@/features/todos/todos-provider';
import { Spacing } from '@/constants/theme';
import { addDays, formatLongDay, todayKey, type DateKey } from '@/lib/dates';

/**
 * The to-dos you both ticked, filed under the day you finished them, newest day first.
 * This is how a finished to-do shows up in the journal. From here the two of you can also
 * agree to remove one.
 */
export function FinishedTodos() {
  const { finished } = useTodos();
  const days = groupByDay(finished);

  if (days.length === 0) {
    return null;
  }

  return (
    <>
      {days.map(({ day, todos }) => (
        <View key={day} style={styles.day}>
          <View>
            <ThemedText type="label" themeColor="textSecondary">
              {dayWord(day)}
            </ThemedText>
            <ThemedText type="subtitle">{formatLongDay(day)}</ThemedText>
          </View>
          {todos.map((todo) => (
            <TodoItem key={todo.id} todo={todo} place="journal" />
          ))}
        </View>
      ))}
    </>
  );
}

/** "Today", "Yesterday", or "Finished together" for older days: the small line above the date. */
function dayWord(day: DateKey): string {
  const today = todayKey();
  if (day === today) {
    return 'Today';
  }
  if (day === addDays(today, -1)) {
    return 'Yesterday';
  }
  return 'Finished together';
}

/** Finished to-dos gathered by journal day, newest day first (they arrive newest first already). */
function groupByDay(finished: TodoRow[]): { day: DateKey; todos: TodoRow[] }[] {
  const byDay = new Map<DateKey, TodoRow[]>();
  for (const todo of finished) {
    if (todo.journal_date) {
      byDay.set(todo.journal_date, [...(byDay.get(todo.journal_date) ?? []), todo]);
    }
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, todos]) => ({ day, todos }));
}

const styles = StyleSheet.create({
  day: {
    gap: Spacing.three,
  },
});
