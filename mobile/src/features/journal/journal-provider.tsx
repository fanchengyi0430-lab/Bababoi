/**
 * The couple's journal (each day's entries, their photos and their comments), loaded once and
 * shared by every screen that shows it (the Journal tab, a day's page, Home), and kept in step
 * between both phones.
 *
 * In preview mode (no backend) it works on a few sample entries held in memory, so the screens
 * can be tried without an account; nothing there is saved.
 */

import { createContext, use, useState, type PropsWithChildren } from 'react';

import {
  createJournalEntry,
  deleteJournalComment,
  deleteJournalPhoto,
  ENTRY_ORDER,
  insertJournalComment,
  isFavourite,
  JOURNAL_COMMENT_ORDER,
  NoteConflictError,
  PHOTO_ORDER,
  photosInTurn,
  saveJournalNote,
  setJournalEntryRemoval,
  setJournalFavourite,
  sortPhotos,
  uploadJournalPhoto,
  withEntryRemovalChange,
  withHeartChange,
  type JournalCommentRow,
  type JournalEntryRow,
  type JournalPhotoRow,
  type PreparedPhoto,
} from '@/features/journal/journal';
import { buildSampleJournal, type SampleJournal } from '@/features/journal/sample-journal';
import { usePhotoLinks } from '@/features/journal/use-photo-links';
import { useLiveRows } from '@/lib/data/use-live-rows';
import { type DateKey } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';
import { usePeople, type People } from '@/lib/people';
import { useSession } from '@/lib/session';

/** One entry with everything in it. */
export type JournalEntry = {
  row: JournalEntryRow;
  /** In the order they are shown. */
  photos: JournalPhotoRow[];
  /** Oldest first. */
  comments: JournalCommentRow[];
};

/** Everything on one day's page. */
export type JournalDay = {
  date: DateKey;
  /** The day's entries that hold something, oldest first. */
  entries: JournalEntry[];
  /** Every photo of the day, entry by entry. */
  photos: JournalPhotoRow[];
  /** How many of the day's entries have words, and how many comments the day has. */
  notes: number;
  comments: number;
  /** The picture that stands for the day: from its first favourite entry, or else its first photo. */
  cover: JournalPhotoRow | null;
  /**
   * The pictures the calendar turns through for the day: the cover first, then one from each
   * entry in turn, so every set of photos gets seen. Only a few, to spare the phone's data.
   */
  slides: JournalPhotoRow[];
};

export type Journal = People & {
  loading: boolean;
  /** A plain sentence when the journal could not be loaded, otherwise null. */
  error: string | null;

  dayOf: (date: DateKey) => JournalDay;
  /** The days with something on their page, newest first. */
  daysWithContent: DateKey[];
  /** Every entry that holds something, newest day first. */
  entries: JournalEntry[];
  /** Where a photo's picture loads from, or null while that is still being found out. */
  photoLink: (photo: JournalPhotoRow) => string | null;

  /** Each of these throws if the change could not be saved. */

  /** Starts a new entry on a day from picked photos; `onProgress` hears how many are uploaded. */
  newEntryWithPhotos: (date: DateKey, photos: PreparedPhoto[], onProgress?: (done: number) => void) => Promise<void>;
  /** Starts a new entry on a day from a note. */
  newEntryWithNote: (date: DateKey, body: string) => Promise<void>;
  /** Adds picked photos to an entry, one after another. */
  addPhotos: (entry: JournalEntryRow, photos: PreparedPhoto[], onProgress?: (done: number) => void) => Promise<void>;
  /**
   * Saves an entry's note. `expectedRevision` is the revision the words were based on. Throws a
   * `NoteConflictError`, saving nothing, if your partner saved the note in the meantime.
   */
  saveNote: (entry: JournalEntryRow, body: string, expectedRevision: number) => Promise<void>;
  /** Switches your own heart on or off. The entry is a favourite once both hearts are on. */
  setFavourite: (entry: JournalEntryRow, favourite: boolean) => Promise<void>;
  /** Asks for an entry to be removed, or takes that back. It goes for good once both have asked. */
  setRemoval: (entry: JournalEntryRow, remove: boolean) => Promise<void>;
  /** Only the person who added a photo can remove it. */
  removePhoto: (photo: JournalPhotoRow) => Promise<void>;
  addComment: (entry: JournalEntryRow, body: string) => Promise<void>;
  removeComment: (comment: JournalCommentRow) => Promise<void>;
};

const JournalContext = createContext<Journal | null>(null);

export function useJournal(): Journal {
  const value = use(JournalContext);
  if (!value) {
    throw new Error('useJournal must be used inside <JournalProvider>');
  }
  return value;
}

/** Puts an entry into a list of entries: in place of the copy that is there, or added if it is new. */
function withEntry(rows: JournalEntryRow[], entry: JournalEntryRow): JournalEntryRow[] {
  return rows.some((row) => row.id === entry.id) ? rows.map((row) => (row.id === entry.id ? entry : row)) : [...rows, entry];
}

/** Gathers rows under a key, e.g. photos under the entry they belong to. */
function groupBy<Row>(rows: Row[], keyOf: (row: Row) => string): Map<string, Row[]> {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) {
      group.push(row);
    } else {
      groups.set(key, [row]);
    }
  }
  return groups;
}

let made = 0;
/** An id for something made in preview mode. */
const freshId = (kind: string) => `sample-${kind}-${Date.now()}-${(made += 1)}`;

/** The sort order to give the next photo added to an entry. */
function nextOrder(photos: JournalPhotoRow[]): number {
  return photos.reduce((highest, photo) => Math.max(highest, photo.sort_order), -1) + 1;
}

export function JournalProvider({ children }: PropsWithChildren) {
  const { status, space } = useSession();
  const people = usePeople();
  const preview = status === 'preview';
  const spaceId = status === 'ready' && space ? space.id : null;
  const meId = people.meId ?? '';

  // Everything is loaded at once. That is fine for a good while (a server answer holds 1000
  // rows); when the journal outgrows it, load by month instead.
  const liveEntries = useLiveRows<JournalEntryRow>('journal_entries', spaceId, ENTRY_ORDER);
  const livePhotos = useLiveRows<JournalPhotoRow>('journal_photos', spaceId, PHOTO_ORDER);
  const liveComments = useLiveRows<JournalCommentRow>('journal_comments', spaceId, JOURNAL_COMMENT_ORDER);
  const [sample, setSample] = useState<SampleJournal>(buildSampleJournal);

  const entryRows = preview ? sample.entries : liveEntries.rows;
  const photoRows = preview ? sample.photos : livePhotos.rows;
  const commentRows = preview ? sample.comments : liveComments.rows;

  const liveLink = usePhotoLinks(preview ? [] : photoRows.map((photo) => photo.storage_path), spaceId !== null);

  const photosByEntry = groupBy(photoRows, (photo) => photo.entry_id);
  const commentsByEntry = groupBy(commentRows, (comment) => comment.entry_id);

  // Entries that hold something (a blank one is only the start of an upload), each day's oldest first.
  const entries: JournalEntry[] = entryRows
    .map((row) => ({
      row,
      photos: sortPhotos(photosByEntry.get(row.id) ?? []),
      comments: [...(commentsByEntry.get(row.id) ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at)),
    }))
    .filter((entry) => entry.row.body.trim() !== '' || entry.photos.length > 0 || entry.comments.length > 0)
    .sort((a, b) => b.row.entry_date.localeCompare(a.row.entry_date) || a.row.created_at.localeCompare(b.row.created_at));
  const entriesByDay = groupBy(entries, (entry) => entry.row.entry_date);

  const shared = {
    ...people,
    entries,
    dayOf: (date: DateKey): JournalDay => {
      const dayEntries = entriesByDay.get(date) ?? [];
      const withPhotos = dayEntries.filter((entry) => entry.photos.length > 0);
      const coverEntry = withPhotos.find((entry) => isFavourite(entry.row)) ?? withPhotos[0];
      // The entry the cover comes from leads; the others follow in the day's order.
      const sets = coverEntry ? [coverEntry, ...withPhotos.filter((entry) => entry !== coverEntry)] : [];
      return {
        date,
        entries: dayEntries,
        photos: dayEntries.flatMap((entry) => entry.photos),
        notes: dayEntries.filter((entry) => entry.row.body.trim() !== '').length,
        comments: dayEntries.reduce((total, entry) => total + entry.comments.length, 0),
        cover: coverEntry?.photos[0] ?? null,
        slides: photosInTurn(sets.map((entry) => entry.photos)),
      };
    },
    daysWithContent: [...entriesByDay.keys()].sort((a, b) => b.localeCompare(a)),
    photoLink: (photo: JournalPhotoRow) => (preview ? (sample.links[photo.storage_path] ?? null) : liveLink(photo.storage_path)),
  };

  let value: Journal;

  if (preview) {
    const now = () => new Date().toISOString();

    const blankEntry = (date: DateKey, body: string): JournalEntryRow => {
      const at = now();
      return {
        id: freshId('entry'),
        couple_id: 'preview',
        entry_date: date,
        body,
        revision: body === '' ? 0 : 1,
        created_by: meId,
        updated_by: meId,
        created_at: at,
        updated_at: at,
        favourite_asked_by: null,
        favourite_asked_at: null,
        favourite_agreed_by: null,
        favourite_agreed_at: null,
        removal_asked_by: null,
        removal_asked_at: null,
      };
    };

    /** Puts picked photos on a sample entry (adding the entry itself if it is new). */
    const putPhotos = (entry: JournalEntryRow, picked: PreparedPhoto[]) => {
      const first = nextOrder(photosByEntry.get(entry.id) ?? []);
      const added = picked.map((photo, index): JournalPhotoRow => {
        const id = freshId('photo');
        return {
          id,
          couple_id: 'preview',
          entry_id: entry.id,
          storage_path: `preview/journal/${entry.id}/${id}.jpg`,
          width: photo.width,
          height: photo.height,
          taken_at: photo.takenAt,
          sort_order: first + index,
          created_by: meId,
          created_at: now(),
        };
      });
      setSample((current) => ({
        ...current,
        entries: withEntry(current.entries, entry),
        photos: [...current.photos, ...added],
        links: { ...current.links, ...Object.fromEntries(added.map((row, index) => [row.storage_path, picked[index].uri])) },
      }));
    };

    const changeEntry = (id: string, change: (entry: JournalEntryRow) => JournalEntryRow) =>
      setSample((current) => ({ ...current, entries: current.entries.map((row) => (row.id === id ? change(row) : row)) }));

    value = {
      ...shared,
      loading: false,
      error: null,
      newEntryWithPhotos: async (date, picked, onProgress) => {
        putPhotos(blankEntry(date, ''), picked);
        onProgress?.(picked.length);
      },
      newEntryWithNote: async (date, body) => {
        const entry = blankEntry(date, body);
        setSample((current) => ({ ...current, entries: withEntry(current.entries, entry) }));
      },
      addPhotos: async (entry, picked, onProgress) => {
        putPhotos(entry, picked);
        onProgress?.(picked.length);
      },
      saveNote: async (entry, body, expectedRevision) => {
        if (entry.revision !== expectedRevision) {
          throw new NoteConflictError();
        }
        if (entry.body !== body) {
          changeEntry(entry.id, (row) => ({ ...row, body, revision: row.revision + 1, updated_by: meId, updated_at: now() }));
        }
      },
      setFavourite: async (entry, favourite) => {
        changeEntry(entry.id, (row) => withHeartChange(row, { by: meId, on: favourite, at: now() }));
      },
      setRemoval: async (entry, remove) => {
        const changed = withEntryRemovalChange(entry, { by: meId, remove, at: now() });
        if (changed) {
          changeEntry(entry.id, () => changed);
          return;
        }
        setSample((current) => ({
          ...current,
          entries: current.entries.filter((row) => row.id !== entry.id),
          photos: current.photos.filter((row) => row.entry_id !== entry.id),
          comments: current.comments.filter((row) => row.entry_id !== entry.id),
        }));
      },
      removePhoto: async (photo) => {
        setSample((current) => ({ ...current, photos: current.photos.filter((row) => row.id !== photo.id) }));
      },
      addComment: async (entry, body) => {
        const added: JournalCommentRow = {
          id: freshId('comment'),
          couple_id: 'preview',
          entry_id: entry.id,
          body,
          created_by: meId,
          created_at: now(),
        };
        setSample((current) => ({ ...current, comments: [...current.comments, added] }));
      },
      removeComment: async (comment) => {
        setSample((current) => ({ ...current, comments: current.comments.filter((row) => row.id !== comment.id) }));
      },
    };
  } else {
    /** Uploads picked photos to an entry, one after another, showing each as it lands. */
    const upload = async (entry: JournalEntryRow, picked: PreparedPhoto[], onProgress?: (done: number) => void) => {
      if (!spaceId) {
        throw new Error('Sign in first.');
      }
      let order = nextOrder(photosByEntry.get(entry.id) ?? []);
      let done = 0;
      try {
        for (const photo of picked) {
          const row = await uploadJournalPhoto(spaceId, entry.id, photo, order);
          order += 1;
          done += 1;
          livePhotos.setRows((rows) => [...rows, row]);
          onProgress?.(done);
        }
      } catch (error) {
        if (done > 0) {
          throw new Error(`${done} of ${picked.length} photos were added. The next one failed: ${friendlyError(error)}`);
        }
        throw error;
      } finally {
        liveEntries.refresh();
        livePhotos.refresh();
      }
    };

    /** Changes one entry on screen straight away, ahead of the database. */
    const changeEntry = (id: string, change: (entry: JournalEntryRow) => JournalEntryRow) =>
      liveEntries.setRows((rows) => rows.map((row) => (row.id === id ? change(row) : row)));

    value = {
      ...shared,
      loading: liveEntries.loading || livePhotos.loading,
      error: liveEntries.error ?? livePhotos.error ?? liveComments.error,
      newEntryWithPhotos: async (date, picked, onProgress) => {
        const entry = await createJournalEntry(date);
        liveEntries.setRows((rows) => withEntry(rows, entry));
        await upload(entry, picked, onProgress);
      },
      newEntryWithNote: async (date, body) => {
        const entry = await createJournalEntry(date, body);
        liveEntries.setRows((rows) => withEntry(rows, entry));
        liveEntries.refresh();
      },
      addPhotos: upload,
      saveNote: async (entry, body, expectedRevision) => {
        try {
          const saved = await saveJournalNote(entry.id, body, expectedRevision);
          liveEntries.setRows((rows) => withEntry(rows, saved));
        } finally {
          // Also after a refused save, so your partner's words are on screen to compare with.
          liveEntries.refresh();
        }
      },
      // Hearts, removal requests and removals show on screen at once; the reload afterwards
      // puts things right if the database said no.
      setFavourite: async (entry, favourite) => {
        changeEntry(entry.id, (row) => withHeartChange(row, { by: meId, on: favourite, at: new Date().toISOString() }));
        try {
          const saved = await setJournalFavourite(entry.id, favourite);
          liveEntries.setRows((rows) => withEntry(rows, saved));
        } finally {
          liveEntries.refresh();
        }
      },
      setRemoval: async (entry, remove) => {
        const changed = withEntryRemovalChange(entry, { by: meId, remove, at: new Date().toISOString() });
        if (changed) {
          changeEntry(entry.id, () => changed);
        } else {
          liveEntries.setRows((rows) => rows.filter((row) => row.id !== entry.id));
        }
        try {
          await setJournalEntryRemoval(entry.id, remove);
        } finally {
          liveEntries.refresh();
          livePhotos.refresh();
          liveComments.refresh();
        }
      },
      removePhoto: async (photo) => {
        livePhotos.setRows((rows) => rows.filter((row) => row.id !== photo.id));
        try {
          await deleteJournalPhoto(photo);
        } finally {
          livePhotos.refresh();
        }
      },
      addComment: async (entry, body) => {
        await insertJournalComment(entry.id, body);
        liveComments.refresh();
      },
      removeComment: async (comment) => {
        liveComments.setRows((rows) => rows.filter((row) => row.id !== comment.id));
        try {
          await deleteJournalComment(comment.id);
        } finally {
          liveComments.refresh();
        }
      },
    };
  }

  return <JournalContext value={value}>{children}</JournalContext>;
}
