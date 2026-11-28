import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ChipButton } from '@/components/ui/chip-button';
import { Notice } from '@/components/ui/notice';
import { TextField } from '@/components/ui/text-field';
import { PillarTint, Spacing } from '@/constants/theme';
import { TodoDetailFields } from '@/features/todos/todo-detail-fields';
import { dueOf, TITLE_MAX_LENGTH, type Due, type TodoRow } from '@/features/todos/todos';
import { useTodos } from '@/features/todos/todos-provider';
import { friendlyError } from '@/lib/errors';

type TodoEditorProps = {
  todo: TodoRow;
  /** Called when editing is over: after a save, or when it is cancelled. */
  onDone: () => void;
};

/**
 * A to-do's words, due date and location, as boxes you can change, with Save and Cancel. It takes the
 * place of the text in the to-do's card while the person who added it is editing.
 */
export function TodoEditor({ todo, onDone }: TodoEditorProps) {
  const { edit } = useTodos();

  const [title, setTitle] = useState(todo.title);
  const [description, setDescription] = useState(todo.description);
  const [due, setDue] = useState<Due | null>(dueOf(todo));
  const [location, setLocation] = useState(todo.location);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const trimmedTitle = title.trim();

  async function save() {
    if (!trimmedTitle || saving) {
      return;
    }
    setProblem(null);
    setSaving(true);
    try {
      await edit(todo, { title: trimmedTitle, description: description.trim(), due, location: location.trim() });
      onDone();
    } catch (error) {
      setProblem(friendlyError(error));
      setSaving(false);
    }
  }

  return (
    <View style={styles.editor}>
      <TextField
        label="To-do"
        hideLabel
        placeholder="What needs doing?"
        value={title}
        onChangeText={setTitle}
        maxLength={TITLE_MAX_LENGTH}
        returnKeyType="done"
        autoFocus
      />

      <TodoDetailFields
        due={due}
        onDueChange={setDue}
        location={location}
        onLocationChange={setLocation}
        description={description}
        onDescriptionChange={setDescription}
      />

      {problem && <Notice tone="error">{problem}</Notice>}

      <View style={styles.buttons}>
        <ChipButton title="Save" icon="tick" tint={PillarTint.todos} onPress={save} loading={saving} disabled={!trimmedTitle} />
        <ChipButton title="Cancel" tint={PillarTint.todos} variant="outline" onPress={onDone} disabled={saving} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  editor: {
    gap: Spacing.two + Spacing.one,
  },
  buttons: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
});
