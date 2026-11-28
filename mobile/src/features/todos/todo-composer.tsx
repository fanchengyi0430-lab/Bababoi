import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { IconButton } from '@/components/ui/icon-button';
import { Notice } from '@/components/ui/notice';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { TodoDetailFields } from '@/features/todos/todo-detail-fields';
import { TITLE_MAX_LENGTH, type Due } from '@/features/todos/todos';
import { useTodos } from '@/features/todos/todos-provider';
import { friendlyError } from '@/lib/errors';

/**
 * Where a new to-do is written: a title, and once you start typing, an optional due date, an
 * optional location and an optional description (links can go in the description).
 */
export function TodoComposer() {
  const { add } = useTodos();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [due, setDue] = useState<Due | null>(null);
  const [location, setLocation] = useState('');
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const trimmedTitle = title.trim();
  const showDetails = trimmedTitle !== '' || description !== '' || due !== null || location !== '';

  async function handleAdd() {
    if (!trimmedTitle || adding) {
      return;
    }
    setProblem(null);
    setAdding(true);
    try {
      await add({ title: trimmedTitle, description: description.trim(), due, location: location.trim() });
      setTitle('');
      setDescription('');
      setDue(null);
      setLocation('');
    } catch (error) {
      setProblem(friendlyError(error));
    } finally {
      setAdding(false);
    }
  }

  return (
    <Card style={styles.card}>
      <View style={styles.titleRow}>
        <View style={styles.titleField}>
          <TextField
            label="New to-do"
            hideLabel
            placeholder="Add something to do…"
            value={title}
            onChangeText={setTitle}
            maxLength={TITLE_MAX_LENGTH}
            returnKeyType="done"
            submitBehavior="submit"
            onSubmitEditing={handleAdd}
          />
        </View>
        <IconButton icon="add" label="Add to the list" variant="filled" onPress={handleAdd} loading={adding} disabled={!trimmedTitle} />
      </View>

      {showDetails && (
        <TodoDetailFields
          due={due}
          onDueChange={setDue}
          location={location}
          onLocationChange={setLocation}
          description={description}
          onDescriptionChange={setDescription}
        />
      )}

      {problem && <Notice tone="error">{problem}</Notice>}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  titleField: {
    flex: 1,
  },
});
