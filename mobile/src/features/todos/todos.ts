/** Shared to-dos: the row shapes, the rules for "done" and for removing, due dates, and the database calls. */

import { addDays, endOfMonth, formatDay, formatMonth, startOfMonth, startOfWeek, type DateKey } from '@/lib/dates';
import { requireSupabase } from '@/lib/supabase';

/** How to read a due date: that exact day, sometime that week, or sometime that month. */
export type DuePrecision = 'none' | 'day' | 'week' | 'month';

/** A row of the `todos` table, exactly as the database returns it. */
export type TodoRow = {
  id: string;
  couple_id: string;
  title: string;
  /** Optional longer text. Links go here too. */
  description: string;
  due_date: DateKey | null;
  due_precision: DuePrecision;
  /** Where it happens, in the person's own words. Empty when none was given. Not checked against any map. */
  location: string;
  /** Whose tick came on first, and when. Empty while nobody has ticked. */
  marked_done_by: string | null;
  marked_done_at: string | null;
  /** The other person, whose tick finished it. */
  agreed_by: string | null;
  /** When both ticks were on. From then on it is finished for good. */
  finished_at: string | null;
  /** The day a finished to-do is filed under in the journal. */
  journal_date: DateKey | null;
  is_finished: boolean;
  /** In a recycle bin since then, and who put it there. Empty while it is on a page. */
  removed_at: string | null;
  removed_by: string | null;
  /** A finished to-do only: who has asked for it to be removed (that takes both of you), and when. */
  removal_asked_by: string | null;
  removal_asked_at: string | null;
  /** When its words or due date were last changed. Empty if they never were. */
  edited_at: string | null;
  /** Who added it, and when. Filled in by the database. */
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

/** A row of the `todo_comments` table. */
export type TodoCommentRow = {
  id: string;
  couple_id: string;
  todo_id: string;
  body: string;
  created_by: string | null;
  created_at: string;
};

export const TITLE_MAX_LENGTH = 200;
export const DESCRIPTION_MAX_LENGTH = 4000;
export const LOCATION_MAX_LENGTH = 200;
export const COMMENT_MAX_LENGTH = 2000;

/** Unfinished ones first, newest at the top of each group. */
export const TODO_ORDER = 'is_finished.asc,created_at.desc';
/** Newest first, so that if there are ever too many to load at once it is the old ones that wait. */
export const COMMENT_ORDER = 'created_at.desc';

// ---------------------------------------------------------------------------
// Done takes both of you: each person has a tick, and both have to be on
// ---------------------------------------------------------------------------

/** Two marks, one per person, seen from one person's side: is mine on, is theirs on. */
export type Pair = { mine: boolean; theirs: boolean };

/** Whose "done" ticks are on. Finished means both. */
export function ticksOf(todo: TodoRow, meId: string | null): Pair {
  if (todo.finished_at) {
    return { mine: true, theirs: true };
  }
  if (!todo.marked_done_at) {
    return { mine: false, theirs: false };
  }
  const mine = todo.marked_done_by === meId;
  return { mine, theirs: !mine };
}

/**
 * Where a to-do stands, from one person's point of view:
 *   open               nobody has ticked it
 *   waitingForPartner  your tick is on; your partner's is not yet
 *   waitingForYou      your partner's tick is on; yours would finish it
 *   finished           both ticks are on
 */
export type TodoState = 'open' | 'waitingForPartner' | 'waitingForYou' | 'finished';

export function todoState(todo: TodoRow, meId: string | null): TodoState {
  const { mine, theirs } = ticksOf(todo, meId);
  return mine && theirs ? 'finished' : mine ? 'waitingForPartner' : theirs ? 'waitingForYou' : 'open';
}

/**
 * What a to-do looks like after someone switches their own tick on or off. This mirrors the
 * database's `set_todo_done`, so the screen can show the change before the database answers.
 * One person can never finish a to-do alone, and nobody can switch off the other's tick.
 */
export function withDoneChange(
  todo: TodoRow,
  change: { by: string; done: boolean; journalDate: DateKey; at: string },
): TodoRow {
  if (todo.finished_at || todo.removed_at) {
    return todo;
  }
  const mineIsOn = todo.marked_done_at !== null && todo.marked_done_by === change.by;
  if (!change.done) {
    return mineIsOn ? { ...todo, marked_done_by: null, marked_done_at: null } : todo;
  }
  if (!todo.marked_done_at) {
    return { ...todo, marked_done_by: change.by, marked_done_at: change.at };
  }
  if (mineIsOn) {
    return todo;
  }
  return { ...todo, agreed_by: change.by, finished_at: change.at, journal_date: change.journalDate, is_finished: true };
}

// ---------------------------------------------------------------------------
// Editing: only the person who added it, and only while it is still on the to-do page
// ---------------------------------------------------------------------------

export function canEdit(todo: TodoRow, meId: string | null): boolean {
  return !todo.finished_at && !todo.removed_at && (todo.created_by === null || todo.created_by === meId);
}

/** What a to-do looks like after its words or due date are changed. Ticks are left alone. */
export function withEdit(todo: TodoRow, changes: NewTodo, at: string): TodoRow {
  const edited: TodoRow = {
    ...todo,
    title: changes.title,
    description: changes.description,
    due_date: changes.due?.date ?? null,
    due_precision: changes.due?.precision ?? 'none',
    location: changes.location,
  };
  const changed =
    edited.title !== todo.title ||
    edited.location !== todo.location ||
    edited.description !== todo.description ||
    edited.due_date !== todo.due_date ||
    edited.due_precision !== todo.due_precision;
  return changed ? { ...edited, edited_at: at } : todo;
}

// ---------------------------------------------------------------------------
// Removing, and the two recycle bins
// ---------------------------------------------------------------------------

/** Each bin keeps this many; one more pushes the oldest out for good. */
export const BIN_SIZE = 4;

/** A to-do that is not finished can be removed only by the person who added it. */
export function canRemoveUnfinished(todo: TodoRow, meId: string | null): boolean {
  return todo.created_by === null || todo.created_by === meId;
}

/** A finished to-do leaves the journal only when both ask. Who has asked so far? */
export function removalAsksOf(todo: TodoRow, meId: string | null): Pair {
  if (!todo.removal_asked_at) {
    return { mine: false, theirs: false };
  }
  const mine = todo.removal_asked_by === meId;
  return { mine, theirs: !mine };
}

/** What a to-do looks like after someone asks to remove it, or takes that back. Mirrors `set_todo_removal`. */
export function withRemovalChange(todo: TodoRow, change: { by: string; remove: boolean; at: string }): TodoRow {
  if (todo.removed_at) {
    return todo;
  }
  if (!todo.finished_at) {
    return change.remove && canRemoveUnfinished(todo, change.by)
      ? { ...todo, removed_at: change.at, removed_by: change.by }
      : todo;
  }
  const iAsked = todo.removal_asked_at !== null && todo.removal_asked_by === change.by;
  if (!change.remove) {
    return iAsked ? { ...todo, removal_asked_by: null, removal_asked_at: null } : todo;
  }
  if (!todo.removal_asked_at) {
    return { ...todo, removal_asked_by: change.by, removal_asked_at: change.at };
  }
  if (iAsked) {
    return todo;
  }
  return { ...todo, removed_at: change.at, removed_by: change.by };
}

/** Back out of the bin, to the page it came from. Mirrors `restore_todo`. */
export function withRestore(todo: TodoRow): TodoRow {
  return { ...todo, removed_at: null, removed_by: null, removal_asked_by: null, removal_asked_at: null };
}

/** One of the two bins, newest removal first: the to-do page's (`finished` false) or the journal's. */
export function binOf(rows: TodoRow[], finished: boolean): TodoRow[] {
  return rows
    .filter((todo) => todo.removed_at !== null && Boolean(todo.finished_at) === finished)
    .sort((a, b) => (b.removed_at ?? '').localeCompare(a.removed_at ?? ''))
    .slice(0, BIN_SIZE);
}

/** Drops what no longer fits in a bin, the way the database does after a removal. */
export function trimBins(rows: TodoRow[]): TodoRow[] {
  const kept = new Set([...binOf(rows, false), ...binOf(rows, true)].map((todo) => todo.id));
  return rows.filter((todo) => todo.removed_at === null || kept.has(todo.id));
}

// ---------------------------------------------------------------------------
// Due dates: exact, or rough
// ---------------------------------------------------------------------------

export type Due = { date: DateKey; precision: Exclude<DuePrecision, 'none'> };

export function dueOf(todo: TodoRow): Due | null {
  return todo.due_date && todo.due_precision !== 'none' ? { date: todo.due_date, precision: todo.due_precision } : null;
}

/** The first and last day a due date covers: one day, a whole week, or a whole month. */
export function dueWindow(due: Due): { start: DateKey; end: DateKey } {
  if (due.precision === 'week') {
    const start = startOfWeek(due.date);
    return { start, end: addDays(start, 6) };
  }
  if (due.precision === 'month') {
    return { start: startOfMonth(due.date), end: endOfMonth(due.date) };
  }
  return { start: due.date, end: due.date };
}

/** A rough due date is saved as the first day of its week or month, so it sorts sensibly. */
export function tidyDue(due: Due): Due {
  return { date: dueWindow(due).start, precision: due.precision };
}

export function dueLabel(due: Due): string {
  const { start } = dueWindow(due);
  if (due.precision === 'week') {
    return `Around the week of ${formatDay(start, false)}`;
  }
  if (due.precision === 'month') {
    return `Sometime in ${formatMonth(start)}`;
  }
  return `Due ${formatDay(start)}`;
}

/** True once the whole due day, week or month has gone by. */
export function isOverdue(due: Due, today: DateKey): boolean {
  return dueWindow(due).end < today;
}

/**
 * The order of the list: first what is waiting for your tick, then whatever is due soonest,
 * then things with no due date, newest first. (A to-do that your tick has just finished stays
 * where it was, at the top, for the moment it is still on show.)
 */
export function sortOpenTodos(rows: TodoRow[], meId: string | null): TodoRow[] {
  const dueEnd = (todo: TodoRow) => {
    const due = dueOf(todo);
    return due ? dueWindow(due).end : '9999-12-31';
  };
  const waiting = (todo: TodoRow) =>
    todoState(todo, meId) === 'waitingForYou' || (todo.finished_at && todo.agreed_by === meId) ? 0 : 1;

  return [...rows].sort(
    (a, b) =>
      waiting(a) - waiting(b) || dueEnd(a).localeCompare(dueEnd(b)) || b.created_at.localeCompare(a.created_at),
  );
}

// ---------------------------------------------------------------------------
// Database calls. Each throws if the change could not be saved.
// ---------------------------------------------------------------------------

export type NewTodo = { title: string; description: string; due: Due | null; location: string };

export async function insertTodo({ title, description, due, location }: NewTodo): Promise<void> {
  const { error } = await requireSupabase()
    .from('todos')
    .insert({ title, description, location, due_date: due?.date ?? null, due_precision: due?.precision ?? 'none' });
  if (error) {
    throw error;
  }
}

/** Changes a to-do's words, due date and location. Only the person who added it can, and only before it is finished. */
export async function updateTodo(id: string, { title, description, due, location }: NewTodo): Promise<void> {
  const { data, error } = await requireSupabase()
    .from('todos')
    .update({ title, description, location, due_date: due?.date ?? null, due_precision: due?.precision ?? 'none' })
    .eq('id', id)
    .select('id');
  if (error) {
    throw error;
  }
  // The database quietly changes nothing when this person is not allowed to edit this to-do.
  if (!data || data.length === 0) {
    throw new Error('Only the person who added a to-do can change it, and only before it is finished.');
  }
}

/** Switches the signed-in person's own tick on or off. `journalDate` is today, where they are. */
export async function setTodoDone(id: string, done: boolean, journalDate: DateKey): Promise<void> {
  const { error } = await requireSupabase().rpc('set_todo_done', {
    p_todo_id: id,
    p_done: done,
    p_journal_date: journalDate,
  });
  if (error) {
    throw error;
  }
}

/**
 * Asks to remove a to-do, or takes that back. Not finished: the person who added it puts it in
 * the to-do bin at once. Finished: it goes to the journal's bin once both of you have asked.
 */
export async function setTodoRemoval(id: string, remove: boolean): Promise<void> {
  const { error } = await requireSupabase().rpc('set_todo_removal', { p_todo_id: id, p_remove: remove });
  if (error) {
    throw error;
  }
}

/** Takes a to-do out of its recycle bin. Either of you can. */
export async function restoreTodo(id: string): Promise<void> {
  const { error } = await requireSupabase().rpc('restore_todo', { p_todo_id: id });
  if (error) {
    throw error;
  }
}

export async function insertTodoComment(todoId: string, body: string): Promise<void> {
  const { error } = await requireSupabase().from('todo_comments').insert({ todo_id: todoId, body });
  if (error) {
    throw error;
  }
}

export async function deleteTodoComment(id: string): Promise<void> {
  const { error } = await requireSupabase().from('todo_comments').delete().eq('id', id);
  if (error) {
    throw error;
  }
}
