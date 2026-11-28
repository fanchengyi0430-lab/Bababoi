/**
 * Everything that takes both of you and that only one of you has done so far: a to-do or a
 * project with one tick, a journal entry with one heart, a request to remove an entry, a
 * finished to-do or a project.
 * Home shows these at the top, split by whose move it is.
 */

import { router } from 'expo-router';

import { type AppIconName } from '@/components/ui/app-icon';
import { PillarTint, type AccentName } from '@/constants/theme';
import { entryRemovalAsksOf, firstLine, heartsOf } from '@/features/journal/journal';
import { useJournal, type JournalEntry } from '@/features/journal/journal-provider';
import { type NudgeWhat } from '@/features/notifications/nudge';
import { finishTicksOf, isFinished, projectRemovalAsksOf } from '@/features/projects/projects';
import { useProjects } from '@/features/projects/projects-provider';
import { removalAsksOf, ticksOf } from '@/features/todos/todos';
import { useTodos } from '@/features/todos/todos-provider';
import { formatDay, type DateKey } from '@/lib/dates';
import { capital } from '@/lib/text';

export type PendingItem = {
  /** Unlike any other item's. */
  key: string;
  icon: AppIconName;
  tint: AccentName;
  /** What it is about: a to-do's title, or an entry's first words. */
  title: string;
  /** Where it is and what has been done so far: "Journal, Fri, Nov 27 · Sam picked it as a favourite". */
  detail: string;
  /** When the first person made their move, for putting the newest first. */
  at: string;
  /** Goes to the page where it can be looked at and answered. */
  open: () => void;
  /** The thing it is about, for nudging your partner when it waits for them. */
  nudge: { what: NudgeWhat; id: string };
  /** For your side only, and only where a yes is harmless: answers it right here. */
  answer?: { label: string; icon: AppIconName; run: () => Promise<void> };
};

export type Pending = {
  /** Your partner has done their half: these wait for you. Newest first. */
  forYou: PendingItem[];
  /** You have done your half: these wait for your partner. Newest first. */
  forPartner: PendingItem[];
  loading: boolean;
};

function openDay(date: DateKey) {
  router.push({ pathname: '/day/[date]', params: { date } });
}

/** A few words that say which entry is meant: its first words, or what it holds. */
function entryTitle(entry: JournalEntry): string {
  const words = firstLine(entry.row.body);
  if (words !== '') {
    return words;
  }
  if (entry.photos.length > 0) {
    return entry.photos.length === 1 ? 'An entry with 1 photo' : `An entry with ${entry.photos.length} photos`;
  }
  return 'A journal entry';
}

export function usePending(): Pending {
  const todos = useTodos();
  const journal = useJournal();
  const projects = useProjects();
  const { meId, partnerName } = todos;
  const partner = capital(partnerName);

  // Each item found, with whether your own half is the one that is done.
  const found: { mine: boolean; item: PendingItem }[] = [];

  // To-dos with one tick on.
  for (const todo of todos.open) {
    const ticks = ticksOf(todo, meId);
    if (ticks.mine === ticks.theirs || !todo.marked_done_at) {
      continue;
    }
    found.push({
      mine: ticks.mine,
      item: {
        key: `tick-${todo.id}`,
        icon: 'tick',
        tint: PillarTint.todos,
        title: todo.title,
        detail: ticks.mine ? `To-do  ·  Your tick is on` : `To-do  ·  ${partner} ticked it. Yours finishes it`,
        at: todo.marked_done_at,
        open: () => router.navigate('/lists'),
        nudge: { what: 'todo', id: todo.id },
        answer: ticks.mine
          ? undefined
          : {
              label: 'Tick',
              icon: 'tick',
              run: () => todos.setDone(todo, true),
            },
      },
    });
  }

  // Finished to-dos one of you has asked to take out of the journal.
  for (const todo of todos.finished) {
    const asks = removalAsksOf(todo, meId);
    if (asks.mine === asks.theirs || !todo.removal_asked_at) {
      continue;
    }
    const day = todo.journal_date;
    found.push({
      mine: asks.mine,
      item: {
        key: `todo-removal-${todo.id}`,
        icon: 'bin',
        tint: 'peach',
        title: todo.title,
        detail: asks.mine
          ? 'Finished to-do  ·  You asked to take it out of the journal'
          : `Finished to-do  ·  ${partner} asked to take it out of the journal`,
        at: todo.removal_asked_at,
        open: () => (day ? openDay(day) : router.navigate('/journal')),
        nudge: { what: 'todo', id: todo.id },
      },
    });
  }

  for (const entry of journal.entries) {
    const { row } = entry;
    const where = `Journal, ${formatDay(row.entry_date)}`;

    // Entries with one heart on.
    const hearts = heartsOf(row, meId);
    if (hearts.mine !== hearts.theirs && row.favourite_asked_at) {
      found.push({
        mine: hearts.mine,
        item: {
          key: `heart-${row.id}`,
          icon: 'heart',
          tint: 'pink',
          title: entryTitle(entry),
          detail: hearts.mine ? `${where}  ·  You picked it as a favourite` : `${where}  ·  ${partner} picked it as a favourite`,
          at: row.favourite_asked_at,
          open: () => openDay(row.entry_date),
          nudge: { what: 'entry', id: row.id },
          answer: hearts.mine
            ? undefined
            : {
                label: 'Agree',
                icon: 'heart',
                run: () => journal.setFavourite(row, true),
              },
        },
      });
    }

    // Entries one of you has asked to remove.
    const asks = entryRemovalAsksOf(row, meId);
    if (asks.mine !== asks.theirs && row.removal_asked_at) {
      found.push({
        mine: asks.mine,
        item: {
          key: `entry-removal-${row.id}`,
          icon: 'bin',
          tint: 'peach',
          title: entryTitle(entry),
          detail: asks.mine ? `${where}  ·  You asked to remove it` : `${where}  ·  ${partner} asked to remove it`,
          at: row.removal_asked_at,
          open: () => openDay(row.entry_date),
          nudge: { what: 'entry', id: row.id },
        },
      });
    }
  }

  for (const { row } of [...projects.active, ...projects.finished]) {
    const openIt = () => router.push({ pathname: '/project/[id]', params: { id: row.id } });

    // Projects with one "finished" tick on.
    const ticks = finishTicksOf(row, meId);
    if (!isFinished(row) && ticks.mine !== ticks.theirs && row.finish_asked_at) {
      found.push({
        mine: ticks.mine,
        item: {
          key: `project-tick-${row.id}`,
          icon: 'projects',
          tint: PillarTint.projects,
          title: row.name,
          detail: ticks.mine ? 'Project  ·  Your "finished" tick is on' : `Project  ·  ${partner} ticked it as finished. Yours finishes it`,
          at: row.finish_asked_at,
          open: openIt,
          nudge: { what: 'project', id: row.id },
          answer: ticks.mine
            ? undefined
            : {
                label: 'Tick',
                icon: 'tick',
                run: () => projects.setFinished(row, true),
              },
        },
      });
    }

    // Projects one of you has asked to remove.
    const asks = projectRemovalAsksOf(row, meId);
    if (asks.mine !== asks.theirs && row.removal_asked_at) {
      found.push({
        mine: asks.mine,
        item: {
          key: `project-removal-${row.id}`,
          icon: 'bin',
          tint: 'peach',
          title: row.name,
          detail: asks.mine ? 'Project  ·  You asked to remove it' : `Project  ·  ${partner} asked to remove it`,
          at: row.removal_asked_at,
          open: openIt,
          nudge: { what: 'project', id: row.id },
        },
      });
    }
  }

  /** One side's items, newest first. */
  const side = (mine: boolean) =>
    found
      .filter((entry) => entry.mine === mine)
      .map((entry) => entry.item)
      .sort((a, b) => b.at.localeCompare(a.at));

  return {
    forYou: side(false),
    forPartner: side(true),
    loading: todos.loading || journal.loading || projects.loading,
  };
}
