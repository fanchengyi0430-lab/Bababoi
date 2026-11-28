import { finishedDayOf } from '@/features/projects/projects';
import { useProjects, type Project } from '@/features/projects/projects-provider';
import { type TodoRow } from '@/features/todos/todos';
import { useTodos } from '@/features/todos/todos-provider';
import { type DateKey } from '@/lib/dates';

/** What is filed in the journal besides its entries. */
export type Filed = {
  loading: boolean;
  /** A plain sentence when the to-dos or the projects could not be loaded, otherwise null. */
  error: string | null;
  /** The days that have a finished to-do or project filed under them. */
  days: DateKey[];
  /** The to-dos finished on a day, most recently finished first. */
  todosOn: (date: DateKey) => TodoRow[];
  /** The projects finished on a day, most recently finished first. */
  projectsOn: (date: DateKey) => Project[];
};

/**
 * What is filed in the journal besides its entries: the to-dos and the projects the two of you
 * finished, each under the day its second tick went on.
 */
export function useFiled(): Filed {
  const todos = useTodos();
  const projects = useProjects();

  const todosByDay = new Map<DateKey, TodoRow[]>();
  for (const todo of todos.finished) {
    if (todo.journal_date) {
      todosByDay.set(todo.journal_date, [...(todosByDay.get(todo.journal_date) ?? []), todo]);
    }
  }

  const projectsByDay = new Map<DateKey, Project[]>();
  for (const project of projects.finished) {
    const day = finishedDayOf(project.row);
    if (day) {
      projectsByDay.set(day, [...(projectsByDay.get(day) ?? []), project]);
    }
  }

  return {
    loading: todos.loading || projects.loading,
    error: todos.error ?? projects.error,
    days: [...new Set([...todosByDay.keys(), ...projectsByDay.keys()])],
    todosOn: (date) => todosByDay.get(date) ?? [],
    projectsOn: (date) => projectsByDay.get(date) ?? [],
  };
}
