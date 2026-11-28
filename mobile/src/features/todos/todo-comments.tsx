import { CommentsToggle } from '@/components/ui/comments-toggle';
import { COMMENT_MAX_LENGTH, type TodoRow } from '@/features/todos/todos';
import { useTodos } from '@/features/todos/todos-provider';

/** The conversation under a to-do: one line when closed, the comments and a box for a new one when open. */
export function TodoComments({ todo }: { todo: TodoRow }) {
  const { commentsFor, meId, nameOf, addComment, removeComment } = useTodos();

  return (
    <CommentsToggle
      comments={commentsFor(todo.id)}
      about={todo.title}
      meId={meId}
      nameOf={nameOf}
      onAdd={(body) => addComment(todo, body)}
      onRemove={removeComment}
      maxLength={COMMENT_MAX_LENGTH}
    />
  );
}
