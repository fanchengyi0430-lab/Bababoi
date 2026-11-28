/**
 * Looking back, for ideas: Home shows one thing the two of you already did (a journal entry or
 * a finished to-do), picked at random, to help decide what to do today. This file holds what can
 * be shown and how the next one is picked; the card that shows it is `look-back-card.tsx`.
 */

import { type JournalEntry } from '@/features/journal/journal-provider';
import { type TodoRow } from '@/features/todos/todos';
import { type DateKey } from '@/lib/dates';
import { scramble } from '@/lib/random';

/** The question over the card. A different one comes up with every pick. */
export const PROMPTS = [
  'Feeling bored?',
  'What should we do today?',
  'What are we feeling today?',
  'Out of ideas?',
  'Need a plan for today?',
  'How about this again?',
  'Remember this one?',
  'Stuck on what to do?',
  'Fancy a repeat?',
  'Looking for something to do?',
] as const;

/** One thing that can come up: a journal entry, or a to-do the two of you finished. */
export type LookBack =
  | { key: string; kind: 'entry'; date: DateKey; entry: JournalEntry }
  | { key: string; kind: 'todo'; date: DateKey; todo: TodoRow };

/** Where the card is in its run: what is up, what has been up, and which question is over it. */
export type Turn = {
  /** The key of what is up; null until the first change, when the first pick stands. */
  key: string | null;
  /** What has already been up in this round. */
  seen: string[];
  /** Which of the `PROMPTS` is showing; null until the first change. */
  prompt: number | null;
};

/** Everything that can come up. Each journal entry and each finished to-do counts once, so all are equally likely. */
export function lookBackPool(entries: JournalEntry[], finished: TodoRow[]): LookBack[] {
  const pool: LookBack[] = entries.map((entry) => ({ key: `entry-${entry.row.id}`, kind: 'entry', date: entry.row.entry_date, entry }));
  for (const todo of finished) {
    if (todo.journal_date) {
      pool.push({ key: `todo-${todo.id}`, kind: 'todo', date: todo.journal_date, todo });
    }
  }
  return pool;
}

/**
 * What is up when the card first shows: a random pick that stays the same from one drawing of
 * the screen to the next, and (nearly always) when something is added to the journal meanwhile.
 */
export function firstPick(pool: LookBack[], seed: number): LookBack | null {
  let pick: LookBack | null = null;
  let lowest = Infinity;
  for (const item of pool) {
    const value = scramble(seed, item.key);
    if (value < lowest) {
      lowest = value;
      pick = item;
    }
  }
  return pick;
}

/**
 * The next thing to show, or null when there is nothing else. Everything gets its turn before
 * anything comes up a second time, and the same thing never comes up twice in a row.
 */
export function nextTurn(pool: LookBack[], turn: Turn, shown: LookBack | null, prompt: number): Turn | null {
  const seen = new Set(turn.seen);
  if (shown) {
    seen.add(shown.key);
  }

  let fresh = pool.filter((item) => !seen.has(item.key));
  let carried = [...seen];
  if (fresh.length === 0) {
    // Everything has had its turn: start a new round, only not with the one that is up now.
    fresh = pool.filter((item) => item.key !== shown?.key);
    carried = shown ? [shown.key] : [];
  }
  if (fresh.length === 0) {
    return null;
  }

  const next = fresh[Math.floor(Math.random() * fresh.length)];
  // Any question but the one that is up.
  const step = 1 + Math.floor(Math.random() * (PROMPTS.length - 1));
  return { key: next.key, seen: carried, prompt: (prompt + step) % PROMPTS.length };
}
