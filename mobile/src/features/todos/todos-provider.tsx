/**
 * The couple's to-dos and their comments, loaded once and shared by every screen that shows
 * them (the to-do tab, Home's summary, the journal), and kept in step between both phones.
 *
 * In preview mode (no backend) it works on a few samples held in memory, so the screens can be
 * tried without an account; nothing there is saved.
 */

import { createContext, use, useEffect, useRef, useState, type PropsWithChildren } from 'react';

import { type AccentName } from '@/constants/theme';
import {
  binOf,
  COMMENT_ORDER,
  deleteTodoComment,
  insertTodo,
  insertTodoComment,
  restoreTodo,
  setTodoDone,
  setTodoRemoval,
  tidyDue,
  TODO_ORDER,
  trimBins,
  updateTodo,
  withDoneChange,
  withEdit,
  withRemovalChange,
  withRestore,
  type NewTodo,
  type TodoCommentRow,
  type TodoRow,
} from '@/features/todos/todos';
import { useLiveRows } from '@/lib/data/use-live-rows';
import { addDays, todayKey } from '@/lib/dates';
import { useSession } from '@/lib/session';

export type Todos = {
  /** On the to-do page: not finished and not in a bin. In no particular order (see `sortOpenTodos`). */
  open: TodoRow[];
  /** In the journal: both ticks on, most recently finished first. */
  finished: TodoRow[];
  /** Finished in the last few seconds. The to-do page keeps showing these for that moment. */
  justFinished: TodoRow[];
  /** The two recycle bins, newest removal first, at most `BIN_SIZE` in each. */
  todoBin: TodoRow[];
  journalBin: TodoRow[];
  /** A to-do's comments, oldest first. */
  commentsFor: (todoId: string) => TodoCommentRow[];
  loading: boolean;
  /** A plain sentence when the to-dos could not be loaded, otherwise null. */
  error: string | null;

  /** The person using this phone ("you" in the wording). A stand-in while previewing. */
  meId: string | null;
  /** "you", the partner's name, or null when nobody is recorded. */
  nameOf: (personId: string | null) => string | null;
  /** The partner's name, for sentences like "Waiting for Ben". */
  partnerName: string;
  /** False until a second person has joined. Until then nothing can be finished: that takes two. */
  hasPartner: boolean;
  /** Each person's own colour. The same person has the same colour on both phones. */
  myTint: AccentName;
  partnerTint: AccentName;

  /** Each of these throws if the change could not be saved. */
  add: (todo: NewTodo) => Promise<void>;
  /** Changes a to-do's words and due date (only the person who added it, before it is finished). */
  edit: (todo: TodoRow, changes: NewTodo) => Promise<void>;
  /** Switches your own tick on or off. */
  setDone: (todo: TodoRow, done: boolean) => Promise<void>;
  /** Asks to remove a to-do, or takes your request back (see `setTodoRemoval`). */
  setRemoval: (todo: TodoRow, remove: boolean) => Promise<void>;
  /** Takes a to-do out of its recycle bin. */
  restore: (todo: TodoRow) => Promise<void>;
  addComment: (todo: TodoRow, body: string) => Promise<void>;
  removeComment: (comment: TodoCommentRow) => Promise<void>;
};

const TodosContext = createContext<Todos | null>(null);

export function useTodos(): Todos {
  const value = use(TodosContext);
  if (!value) {
    throw new Error('useTodos must be used inside <TodosProvider>');
  }
  return value;
}

export function TodosProvider({ children }: PropsWithChildren) {
  const { status, userId, space, members } = useSession();
  const preview = status === 'preview';
  const spaceId = status === 'ready' && space ? space.id : null;

  const liveTodos = useLiveRows<TodoRow>('todos', spaceId, TODO_ORDER);
  const liveComments = useLiveRows<TodoCommentRow>('todo_comments', spaceId, COMMENT_ORDER);
  const [sampleTodos, setSampleTodos] = useState<TodoRow[]>(SAMPLE_TODOS);
  const [sampleComments, setSampleComments] = useState<TodoCommentRow[]>(SAMPLE_COMMENTS);

  const todos = preview ? sampleTodos : liveTodos.rows;
  const comments = preview ? sampleComments : liveComments.rows;
  const freshlyFinished = useJustFinished(todos);

  const meId = preview ? PREVIEW_ME : userId;
  const partner = members.find((member) => member.id !== userId);
  const partnerName = partner?.displayName?.trim() || 'your partner';
  const hasPartner = preview || members.length > 1;

  // Members come in the order they joined: the first is pink, the second lilac.
  const myTint: AccentName = members.findIndex((member) => member.id === userId) === 1 ? 'lilac' : 'pink';
  const partnerTint: AccentName = myTint === 'pink' ? 'lilac' : 'pink';

  const onPages = todos.filter((todo) => !todo.removed_at);
  const finished = onPages
    .filter((todo) => todo.finished_at)
    .sort((a, b) => (b.finished_at ?? '').localeCompare(a.finished_at ?? ''));

  const shared = {
    open: onPages.filter((todo) => !todo.finished_at),
    finished,
    justFinished: finished.filter((todo) => freshlyFinished.has(todo.id)),
    todoBin: binOf(todos, false),
    journalBin: binOf(todos, true),
    commentsFor: (todoId: string) =>
      comments.filter((comment) => comment.todo_id === todoId).sort((a, b) => a.created_at.localeCompare(b.created_at)),
    meId,
    nameOf: (personId: string | null) => (!personId ? null : personId === meId ? 'you' : partnerName),
    partnerName,
    hasPartner,
    myTint,
    partnerTint,
  };

  /** Changes one to-do in a list, leaving the others alone. */
  const changeOne = (rows: TodoRow[], id: string, change: (todo: TodoRow) => TodoRow) =>
    rows.map((row) => (row.id === id ? change(row) : row));

  /** What switching this person's tick turns a to-do into, right now. */
  const doneChange = (done: boolean) => {
    const change = { by: meId ?? '', done, journalDate: todayKey(), at: new Date().toISOString() };
    return (todo: TodoRow) => withDoneChange(todo, change);
  };

  /** The same for changing its words and due date. */
  const editChange = (changes: NewTodo) => {
    const tidy = { ...changes, due: changes.due ? tidyDue(changes.due) : null };
    const at = new Date().toISOString();
    return (todo: TodoRow) => withEdit(todo, tidy, at);
  };

  /** The same for asking to remove a to-do. */
  const removalChange = (remove: boolean) => {
    const change = { by: meId ?? '', remove, at: new Date().toISOString() };
    return (todo: TodoRow) => withRemovalChange(todo, change);
  };

  let value: Todos;

  if (preview) {
    value = {
      ...shared,
      loading: false,
      error: null,
      add: async ({ title, description, due, location }) => {
        const added = sampleTodo({ title, description, location, due: due ? tidyDue(due) : null });
        setSampleTodos((rows) => [added, ...rows]);
      },
      edit: async (todo, changes) => {
        const change = editChange(changes);
        setSampleTodos((rows) => changeOne(rows, todo.id, change));
      },
      setDone: async (todo, done) => {
        const change = doneChange(done);
        setSampleTodos((rows) => changeOne(rows, todo.id, change));
      },
      setRemoval: async (todo, remove) => {
        const change = removalChange(remove);
        setSampleTodos((rows) => trimBins(changeOne(rows, todo.id, change)));
      },
      restore: async (todo) => {
        setSampleTodos((rows) => changeOne(rows, todo.id, withRestore));
      },
      addComment: async (todo, body) => {
        const added = sampleComment(todo.id, body, PREVIEW_ME);
        setSampleComments((rows) => [...rows, added]);
      },
      removeComment: async (comment) => {
        setSampleComments((rows) => rows.filter((row) => row.id !== comment.id));
      },
    };
  } else {
    value = {
      ...shared,
      loading: liveTodos.loading,
      error: liveTodos.error ?? liveComments.error,
      add: async ({ title, description, due, location }) => {
        await insertTodo({ title, description, location, due: due ? tidyDue(due) : null });
        liveTodos.refresh();
      },
      edit: async (todo, changes) => {
        const change = editChange(changes);
        await updateTodo(todo.id, { ...changes, due: changes.due ? tidyDue(changes.due) : null });
        liveTodos.setRows((rows) => changeOne(rows, todo.id, change));
        liveTodos.refresh();
      },
      // Ticking, removing and restoring show on screen at once; the reload afterwards puts
      // things right if the database said no.
      setDone: async (todo, done) => {
        const change = doneChange(done);
        liveTodos.setRows((rows) => changeOne(rows, todo.id, change));
        try {
          await setTodoDone(todo.id, done, todayKey());
        } finally {
          liveTodos.refresh();
        }
      },
      setRemoval: async (todo, remove) => {
        const change = removalChange(remove);
        liveTodos.setRows((rows) => trimBins(changeOne(rows, todo.id, change)));
        try {
          await setTodoRemoval(todo.id, remove);
        } finally {
          liveTodos.refresh();
          liveComments.refresh();
        }
      },
      restore: async (todo) => {
        liveTodos.setRows((rows) => changeOne(rows, todo.id, withRestore));
        try {
          await restoreTodo(todo.id);
        } finally {
          liveTodos.refresh();
        }
      },
      addComment: async (todo, body) => {
        await insertTodoComment(todo.id, body);
        liveComments.refresh();
      },
      removeComment: async (comment) => {
        liveComments.setRows((rows) => rows.filter((row) => row.id !== comment.id));
        try {
          await deleteTodoComment(comment.id);
        } finally {
          liveComments.refresh();
        }
      },
    };
  }

  return <TodosContext value={value}>{children}</TodosContext>;
}

// ---------------------------------------------------------------------------
// Noticing the moment a to-do is finished
// ---------------------------------------------------------------------------

/** How long a to-do stays on the to-do page after its second tick, so the finish can be seen. */
const CELEBRATION_MS = 2600;

type Watch = {
  /** Every to-do and whether it is finished, as one string: cheap to compare. */
  key: string;
  /** The ones that were not finished the last time the list changed. */
  unfinished: ReadonlySet<string>;
};

/**
 * The ids of the to-dos that went from "not finished" to "finished" in the last few seconds,
 * whoever's tick did it: yours, or your partner's arriving from their phone. To-dos that were
 * already finished when the list first loaded do not count.
 */
function useJustFinished(todos: TodoRow[]): ReadonlySet<string> {
  const [watch, setWatch] = useState<Watch>({ key: '', unfinished: new Set() });
  const [fresh, setFresh] = useState<readonly string[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  // The list has changed since the last look: note which to-dos have just been finished.
  const key = todos.map((todo) => (todo.finished_at ? `${todo.id}!` : todo.id)).join(' ');
  if (key !== watch.key) {
    const newly = todos.filter((todo) => todo.finished_at && watch.unfinished.has(todo.id)).map((todo) => todo.id);
    setWatch({ key, unfinished: new Set(todos.filter((todo) => !todo.finished_at).map((todo) => todo.id)) });
    if (newly.length > 0) {
      setFresh((ids) => [...ids, ...newly.filter((id) => !ids.includes(id))]);
    }
  }

  // Each one stops counting a few seconds after it was noticed.
  useEffect(() => {
    const running = timers.current;
    for (const id of fresh) {
      if (!running.has(id)) {
        running.set(
          id,
          setTimeout(() => {
            running.delete(id);
            setFresh((ids) => ids.filter((other) => other !== id));
          }, CELEBRATION_MS),
        );
      }
    }
  }, [fresh]);

  useEffect(() => {
    const running = timers.current;
    return () => {
      for (const timer of running.values()) {
        clearTimeout(timer);
      }
      running.clear();
    };
  }, []);

  return new Set(fresh);
}

// ---------------------------------------------------------------------------
// Samples for preview mode
// ---------------------------------------------------------------------------

/** Stand-ins for the two people while previewing. */
const PREVIEW_ME = 'preview-you';
const PREVIEW_PARTNER = 'preview-partner';

let sampleCount = 0;

/** A moment `minutesAgo` minutes before the app was opened. */
function sampleTime(minutesAgo: number): string {
  return new Date(Date.now() - minutesAgo * 60_000).toISOString();
}

/** The parts of a to-do that say where it stands: ticks, finished, removal. */
type Standing = Partial<
  Pick<
    TodoRow,
    | 'marked_done_by'
    | 'marked_done_at'
    | 'agreed_by'
    | 'finished_at'
    | 'journal_date'
    | 'removed_at'
    | 'removed_by'
    | 'removal_asked_by'
    | 'removal_asked_at'
  >
>;

function sampleTodo(
  fields: Omit<NewTodo, 'location'> & { location?: string; by?: string; minutesAgo?: number },
  standing: Standing = {},
): TodoRow {
  sampleCount += 1;
  const createdAt = sampleTime(fields.minutesAgo ?? 0);
  return {
    id: `sample-${sampleCount}`,
    couple_id: 'preview',
    title: fields.title,
    description: fields.description,
    due_date: fields.due?.date ?? null,
    due_precision: fields.due?.precision ?? 'none',
    location: fields.location ?? '',
    marked_done_by: null,
    marked_done_at: null,
    agreed_by: null,
    finished_at: null,
    journal_date: null,
    removed_at: null,
    removed_by: null,
    removal_asked_by: null,
    removal_asked_at: null,
    edited_at: null,
    created_by: fields.by ?? PREVIEW_ME,
    updated_by: fields.by ?? PREVIEW_ME,
    created_at: createdAt,
    updated_at: createdAt,
    ...standing,
    is_finished: Boolean(standing.finished_at),
  };
}

function sampleComment(todoId: string, body: string, by: string, minutesAgo = 0): TodoCommentRow {
  sampleCount += 1;
  return {
    id: `sample-comment-${sampleCount}`,
    couple_id: 'preview',
    todo_id: todoId,
    body,
    created_by: by,
    created_at: sampleTime(minutesAgo),
  };
}

const today = todayKey();
const HOUR = 60;

// On the to-do page.

const cabin = sampleTodo({
  title: 'Book the cabin for the hiking weekend',
  description:
    'The one by the lake with the wood stove, if it is still free. Listing: https://www.example.com/cabins/lakeside\n\n' +
    'Things to check before paying: is the road ploughed in winter, can we bring the dog, and is there a grill for the steak night. ' +
    'If it is taken, the second choice is the A-frame further up the valley.',
  due: tidyDue({ date: addDays(today, 9), precision: 'week' }),
  location: 'Lakeside cabins, north valley',
  by: PREVIEW_PARTNER,
  minutesAgo: 26 * HOUR,
});

// Your partner's tick is on: yours finishes it.
const protein = sampleTodo(
  {
    title: 'Buy more protein powder',
    description: 'Vanilla this time.',
    due: { date: addDays(today, 2), precision: 'day' },
    location: 'The sports shop on Main Street',
    minutesAgo: 5 * HOUR,
  },
  { marked_done_by: PREVIEW_PARTNER, marked_done_at: sampleTime(35) },
);

const iceCream = sampleTodo({
  title: 'Pick a new ice cream place to try',
  description: '',
  due: tidyDue({ date: today, precision: 'month' }),
  minutesAgo: 50 * HOUR,
});

// Your tick is on: waiting for your partner's.
const plants = sampleTodo(
  { title: 'Water the plants', description: '', due: null, by: PREVIEW_PARTNER, minutesAgo: 30 * HOUR },
  { marked_done_by: PREVIEW_ME, marked_done_at: sampleTime(90) },
);

// In the journal.

const cards = sampleTodo(
  { title: 'Find the missing playing cards', description: 'They were under the sofa.', due: null, minutesAgo: 75 * HOUR },
  {
    marked_done_by: PREVIEW_ME,
    marked_done_at: sampleTime(27 * HOUR),
    agreed_by: PREVIEW_PARTNER,
    finished_at: sampleTime(26 * HOUR),
    journal_date: addDays(today, -1),
  },
);

// Your partner has asked to take this one out of the journal: it goes if you ask too.
const movie = sampleTodo(
  { title: 'Watch the worst-rated film we can find', description: '', due: null, by: PREVIEW_PARTNER, minutesAgo: 120 * HOUR },
  {
    marked_done_by: PREVIEW_PARTNER,
    marked_done_at: sampleTime(74 * HOUR),
    agreed_by: PREVIEW_ME,
    finished_at: sampleTime(73 * HOUR),
    journal_date: addDays(today, -3),
    removal_asked_by: PREVIEW_PARTNER,
    removal_asked_at: sampleTime(4 * HOUR),
  },
);

// In the recycle bins.

const broccoli = sampleTodo(
  { title: 'Buy broccoli', description: 'We already had some.', due: null, minutesAgo: 60 * HOUR },
  { removed_at: sampleTime(3 * HOUR), removed_by: PREVIEW_ME },
);

const steakNight = sampleTodo(
  { title: 'Plan the steak night', description: '', due: null, minutesAgo: 200 * HOUR },
  {
    marked_done_by: PREVIEW_ME,
    marked_done_at: sampleTime(150 * HOUR),
    agreed_by: PREVIEW_PARTNER,
    finished_at: sampleTime(149 * HOUR),
    journal_date: addDays(today, -6),
    removal_asked_by: PREVIEW_PARTNER,
    removal_asked_at: sampleTime(50 * HOUR),
    removed_at: sampleTime(49 * HOUR),
    removed_by: PREVIEW_ME,
  },
);

const SAMPLE_TODOS: TodoRow[] = [cabin, protein, iceCream, plants, cards, movie, broccoli, steakNight];

const SAMPLE_COMMENTS: TodoCommentRow[] = [
  sampleComment(cabin.id, 'I asked: dogs are fine, and the road is ploughed.', PREVIEW_PARTNER, 20 * HOUR),
  sampleComment(cabin.id, 'Perfect. I will book it tonight.', PREVIEW_ME, 19 * HOUR),
  sampleComment(cards.id, 'All of them accounted for!', PREVIEW_PARTNER, 26 * HOUR),
];
