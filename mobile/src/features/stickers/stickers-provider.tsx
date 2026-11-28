/**
 * Gathers, once for the whole app, what the journal offers the falling stickers: the stickers
 * its words bring out and the photos that may fall. Every screen then makes its own pick from
 * this (see `falling-stickers.tsx`), so the journal is read through once, not once per screen.
 */

import { createContext, use, type PropsWithChildren } from 'react';

import { isFavourite } from '@/features/journal/journal';
import { useJournal } from '@/features/journal/journal-provider';
import { finishedDayOf } from '@/features/projects/projects';
import { useProjects } from '@/features/projects/projects-provider';
import { useSpecialDays } from '@/features/special-days/special-days-provider';
import { EMPTY_POOL, wordPool, type Mention, type PhotoChoice, type StickerPool } from '@/features/stickers/sticker-mix';
import { useTodos } from '@/features/todos/todos-provider';
import { addDays, daysBetween, todayKey } from '@/lib/dates';

/** A special day counts from this many days before it to this many days after. */
const SPECIAL_DAY_BEFORE = 7;
const SPECIAL_DAY_AFTER = 2;
/** How much more a special day that is nearly here counts than an ordinary mention. */
const SPECIAL_DAY_BOOST = 3;
/** A favourite entry's words count this many times over. */
const FAVOURITE_BOOST = 2;
/** Photos from entries newer than this (in days) may fall even when the entry is not a favourite. */
const RECENT_PHOTO_DAYS = 30;

const StickerPoolContext = createContext<StickerPool>(EMPTY_POOL);

/** What the journal offers the fall. Empty outside the provider: the decoration must never stop a screen from showing. */
export function useStickerPool(): StickerPool {
  return use(StickerPoolContext);
}

export function StickersProvider({ children }: PropsWithChildren) {
  const journal = useJournal();
  const todos = useTodos();
  const projects = useProjects();
  const special = useSpecialDays();
  const today = todayKey();

  // Everything written in the journal: notes with their comments, and what was finished.
  const mentions: Mention[] = [];
  for (const { row, comments } of journal.entries) {
    mentions.push({
      text: [row.body, ...comments.map((comment) => comment.body)].join('\n'),
      date: row.entry_date,
      boost: isFavourite(row) ? FAVOURITE_BOOST : 1,
    });
  }
  for (const todo of todos.finished) {
    mentions.push({ text: `${todo.title}\n${todo.description}\n${todo.location}`, date: todo.journal_date });
  }
  for (const { row } of projects.finished) {
    mentions.push({ text: `${row.name}\n${row.metric_name}`, date: finishedDayOf(row) });
  }
  // A special day that is nearly here (or just was) joins in: a birthday brings the cake.
  for (const occasion of special.occasionsBetween(addDays(today, -SPECIAL_DAY_AFTER), addDays(today, SPECIAL_DAY_BEFORE))) {
    const kind = occasion.kind === 'birthday' || occasion.kind === 'anniversary' ? occasion.kind : '';
    mentions.push({ text: `${occasion.name}\n${kind}`, date: today, boost: SPECIAL_DAY_BOOST });
  }

  // The photos: a favourite entry's first photo, and a recent entry's (those count for less).
  const photos: PhotoChoice[] = [];
  for (const { row, photos: entryPhotos } of journal.entries) {
    const first = entryPhotos[0];
    if (!first) {
      continue;
    }
    if (isFavourite(row)) {
      photos.push({ photo: first, weight: 3 });
    } else if (daysBetween(row.entry_date, today) <= RECENT_PHOTO_DAYS) {
      photos.push({ photo: first, weight: 1 });
    }
  }

  const pool: StickerPool = { words: wordPool(mentions, today), photos };

  return <StickerPoolContext value={pool}>{children}</StickerPoolContext>;
}
