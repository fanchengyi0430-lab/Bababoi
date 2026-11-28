/** The shared to-do list: add things, talk about them, and tick them off together (it takes both ticks). */
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { FinishedShelf, type FinishedThing } from '@/components/ui/finished-shelf';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { PillarTint, Spacing } from '@/constants/theme';
import { RecycleBin } from '@/features/todos/recycle-bin';
import { TodoComposer } from '@/features/todos/todo-composer';
import { TodoItem } from '@/features/todos/todo-item';
import { sortOpenTodos, todoState } from '@/features/todos/todos';
import { useTodos } from '@/features/todos/todos-provider';

export default function TodosScreen() {
  const { open, justFinished, finished, loading, error, meId } = useTodos();
  // A to-do that was finished a moment ago stays on show here briefly, both ticks lit.
  const todos = sortOpenTodos([...open, ...justFinished], meId);
  const waitingForYou = open.filter((todo) => todoState(todo, meId) === 'waitingForYou').length;

  // The finished ones, each with the journal day it is kept under.
  const shelf: FinishedThing[] = [];
  for (const todo of finished) {
    if (todo.journal_date) {
      shelf.push({ id: todo.id, title: todo.title, date: todo.journal_date, detail: todo.location.trim() || null });
    }
  }

  const summary = loading
    ? 'Loading…'
    : open.length === 0
      ? 'Nothing waiting'
      : waitingForYou > 0
        ? `${open.length} to do  ·  ${waitingForYou} waiting for your tick`
        : `${open.length} to do`;

  return (
    <Screen inTabs>
      <View style={styles.header}>
        <ThemedText type="title">To-dos</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {summary}
        </ThemedText>
      </View>

      <TodoComposer />

      {error && <Notice tone="error">{error}</Notice>}

      {!loading && !error && todos.length === 0 && (
        <Card>
          <EmptyState
            icon="lists"
            tint={PillarTint.todos}
            title="Nothing on the list"
            body="Add the first thing above. It shows up on both your phones."
          />
        </Card>
      )}

      {todos.map((todo) => (
        <TodoItem key={todo.id} todo={todo} place="todos" />
      ))}

      <ThemedText type="small" themeColor="textSecondary" style={styles.footnote}>
        A to-do is finished once you have both ticked it. It then moves to the Journal, under that day.
      </ThemedText>

      {!loading && !error && (
        <>
          <FinishedShelf items={shelf} one="to-do" many="to-dos" tint={PillarTint.todos} />
          <RecycleBin place="todos" />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: Spacing.one,
  },
  footnote: {
    textAlign: 'center',
    paddingHorizontal: Spacing.three,
  },
});
