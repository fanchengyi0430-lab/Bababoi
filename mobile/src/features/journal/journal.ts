/**
 * The journal's rules and database calls.
 *
 * A day can hold several entries. Each entry is its own little set: photos, one note the two of
 * you both write in, and comments. An entry becomes a favourite when both of you have switched
 * your heart on for it, and it is removed only when both of you have asked.
 */

import { readFileBytes } from '@/features/journal/read-file-bytes';
import { type Pair } from '@/features/todos/todos';
import { type DateKey } from '@/lib/dates';
import { requireSupabase } from '@/lib/supabase';

export const NOTE_MAX_LENGTH = 20000;
export const JOURNAL_COMMENT_MAX_LENGTH = 2000;
/** How many photos can be picked in one go. */
export const PHOTOS_AT_ONCE = 10;

/** The private storage bucket the photo files live in, one folder per space. */
export const MEDIA_BUCKET = 'couple-media';

/** One entry of a day. A day can have several. */
export type JournalEntryRow = {
  id: string;
  couple_id: string;
  entry_date: DateKey;
  /** The shared note. Empty while nobody has written anything. */
  body: string;
  /** How many times the note's words have been saved. Used to notice two people editing at once. */
  revision: number;
  created_by: string | null;
  /** Who last changed the note's words. */
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  /** The heart that was switched on first, and when. */
  favourite_asked_by: string | null;
  favourite_asked_at: string | null;
  /** The second person's heart: with it, the entry is a favourite. */
  favourite_agreed_by: string | null;
  favourite_agreed_at: string | null;
  /** Who first asked for the entry to be removed, and when. */
  removal_asked_by: string | null;
  removal_asked_at: string | null;
};

export type JournalPhotoRow = {
  id: string;
  couple_id: string;
  entry_id: string;
  /** Where the file is in the storage bucket. */
  storage_path: string;
  width: number | null;
  height: number | null;
  /** When the photo was taken, if the phone recorded it. */
  taken_at: string | null;
  sort_order: number;
  created_by: string | null;
  created_at: string;
};

export type JournalCommentRow = {
  id: string;
  couple_id: string;
  entry_id: string;
  body: string;
  created_by: string | null;
  created_at: string;
};

/** Sort orders for loading each table (see `useLiveRows`). */
export const ENTRY_ORDER = 'entry_date.desc,created_at.asc';
export const PHOTO_ORDER = 'sort_order.asc,created_at.asc';
export const JOURNAL_COMMENT_ORDER = 'created_at.asc';

/** A photo that has been picked and made ready to upload: a JPEG file on this device. */
export type PreparedPhoto = {
  uri: string;
  width: number;
  height: number;
  /** When it was taken (ISO text), if the photo says. */
  takenAt: string | null;
};

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

/** Photos in the order they are shown: their saved order, then oldest first. */
export function sortPhotos(photos: JournalPhotoRow[]): JournalPhotoRow[] {
  return [...photos].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
}

/** How many of a day's photos the calendar turns through at most. */
export const CALENDAR_PHOTOS_PER_DAY = 6;

/**
 * Takes photos from several sets in turn: the first of each set, then the second of each, and
 * so on, until there are enough. With one set it is simply that set's first photos.
 */
export function photosInTurn<Photo>(sets: Photo[][], limit = CALENDAR_PHOTOS_PER_DAY): Photo[] {
  const taken: Photo[] = [];
  const longest = sets.reduce((most, set) => Math.max(most, set.length), 0);
  for (let place = 0; place < longest; place += 1) {
    for (const set of sets) {
      if (place < set.length && taken.length < limit) {
        taken.push(set[place]);
      }
    }
  }
  return taken;
}

/** The first line of a note, for a one-line summary. */
export function firstLine(body: string): string {
  return body.trim().split('\n')[0]?.trim() ?? '';
}

/** Whose hearts are on for an entry. Both on means it is a favourite. */
export function heartsOf(entry: JournalEntryRow, meId: string | null): Pair {
  if (!entry.favourite_asked_at) {
    return { mine: false, theirs: false };
  }
  if (entry.favourite_agreed_at) {
    return { mine: true, theirs: true };
  }
  const mine = entry.favourite_asked_by === meId;
  return { mine, theirs: !mine };
}

export function isFavourite(entry: JournalEntryRow): boolean {
  return Boolean(entry.favourite_agreed_at);
}

/**
 * What an entry looks like after someone switches their own heart on or off. This mirrors the
 * database's `set_journal_favourite`, so the screen can show the change before the database
 * answers. One person can never make a favourite alone, and nobody can switch off the other's heart.
 */
export function withHeartChange(entry: JournalEntryRow, change: { by: string; on: boolean; at: string }): JournalEntryRow {
  const mineIsFirst = entry.favourite_asked_at !== null && entry.favourite_asked_by === change.by;
  const mineIsSecond = entry.favourite_agreed_at !== null && entry.favourite_agreed_by === change.by;

  if (!change.on) {
    if (mineIsSecond) {
      return { ...entry, favourite_agreed_by: null, favourite_agreed_at: null };
    }
    if (mineIsFirst) {
      // The other person's heart (if on) becomes the first.
      return {
        ...entry,
        favourite_asked_by: entry.favourite_agreed_by,
        favourite_asked_at: entry.favourite_agreed_at,
        favourite_agreed_by: null,
        favourite_agreed_at: null,
      };
    }
    return entry;
  }

  if (!entry.favourite_asked_at) {
    return { ...entry, favourite_asked_by: change.by, favourite_asked_at: change.at };
  }
  if (mineIsFirst || mineIsSecond || entry.favourite_agreed_at) {
    return entry;
  }
  return { ...entry, favourite_agreed_by: change.by, favourite_agreed_at: change.at };
}

/** Who has asked for an entry to be removed. It goes only when both have. */
export function entryRemovalAsksOf(entry: JournalEntryRow, meId: string | null): Pair {
  if (!entry.removal_asked_at) {
    return { mine: false, theirs: false };
  }
  const mine = entry.removal_asked_by === meId;
  return { mine, theirs: !mine };
}

/**
 * What an entry looks like after someone asks to remove it, or takes that back: the changed
 * entry, or null when that was the second request and the entry is now gone. Mirrors the
 * database's `set_journal_entry_removal`.
 */
export function withEntryRemovalChange(
  entry: JournalEntryRow,
  change: { by: string; remove: boolean; at: string },
): JournalEntryRow | null {
  const mine = entry.removal_asked_at !== null && entry.removal_asked_by === change.by;

  if (!change.remove) {
    return mine ? { ...entry, removal_asked_by: null, removal_asked_at: null } : entry;
  }
  if (!entry.removal_asked_at) {
    return { ...entry, removal_asked_by: change.by, removal_asked_at: change.at };
  }
  return mine ? entry : null;
}

/** Only the person who added a photo can remove it (or anyone, if that person is gone). */
export function canRemovePhoto(photo: JournalPhotoRow, meId: string | null): boolean {
  return photo.created_by === null || photo.created_by === meId;
}

// ---------------------------------------------------------------------------
// Entries and their notes
// ---------------------------------------------------------------------------

/**
 * Thrown when a note could not be saved because your partner saved theirs first. Nothing was
 * overwritten: the person decides whether to keep their own words or take their partner's.
 */
export class NoteConflictError extends Error {
  constructor() {
    super('Your partner changed this note while you were writing.');
    this.name = 'NoteConflictError';
  }
}

/**
 * Starts a new entry on a day. With no words it starts blank, ready for photos (and a blank
 * one you already have on that day is handed back rather than making another).
 */
export async function createJournalEntry(date: DateKey, body = ''): Promise<JournalEntryRow> {
  const { data, error } = await requireSupabase().rpc('create_journal_entry', { p_entry_date: date, p_body: body });
  if (error) {
    throw error;
  }
  return data as JournalEntryRow;
}

/**
 * Saves an entry's note. `expectedRevision` is the revision the words were based on (0 for a
 * blank note). If the note has been saved by someone else since, nothing is written and a
 * `NoteConflictError` is thrown.
 */
export async function saveJournalNote(entryId: string, body: string, expectedRevision: number): Promise<JournalEntryRow> {
  const { data, error } = await requireSupabase().rpc('save_journal_note', {
    p_entry_id: entryId,
    p_body: body,
    p_expected_revision: expectedRevision,
  });
  if (error) {
    // The database's own code for "someone else got there first".
    if (error.code === 'BB409') {
      throw new NoteConflictError();
    }
    throw error;
  }
  return data as JournalEntryRow;
}

/** Switches your own heart on or off for an entry. Returns the entry as it now stands. */
export async function setJournalFavourite(entryId: string, favourite: boolean): Promise<JournalEntryRow> {
  const { data, error } = await requireSupabase().rpc('set_journal_favourite', { p_entry_id: entryId, p_favourite: favourite });
  if (error) {
    throw error;
  }
  return data as JournalEntryRow;
}

/**
 * Asks for an entry to be removed, or takes that back. Returns true when this was the second
 * request and the entry is now gone for good; its photo files are then removed too.
 */
export async function setJournalEntryRemoval(entryId: string, remove: boolean): Promise<boolean> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('set_journal_entry_removal', { p_entry_id: entryId, p_remove: remove });
  if (error) {
    throw error;
  }
  const result = data as { removed: boolean; paths: string[] } | null;
  if (!result?.removed) {
    return false;
  }
  // The entry is gone either way. Files that could not be removed only take up space, so that
  // is not reported as a failure.
  if (result.paths.length > 0) {
    await supabase.storage.from(MEDIA_BUCKET).remove(result.paths);
  }
  return true;
}

// ---------------------------------------------------------------------------
// Photos
// ---------------------------------------------------------------------------

/** A file name nothing else in the folder has. */
function freshFileName(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Uploads one prepared photo to an entry: the file first, then its row. If the row cannot be
 * written, the file is taken away again so nothing is left behind.
 */
export async function uploadJournalPhoto(
  spaceId: string,
  entryId: string,
  photo: PreparedPhoto,
  sortOrder: number,
): Promise<JournalPhotoRow> {
  const supabase = requireSupabase();
  const path = `${spaceId}/journal/${entryId}/${freshFileName()}.jpg`;
  const bytes = await readFileBytes(photo.uri);

  const upload = await supabase.storage.from(MEDIA_BUCKET).upload(path, bytes, { contentType: 'image/jpeg' });
  if (upload.error) {
    throw upload.error;
  }

  const { data, error } = await supabase
    .from('journal_photos')
    .insert({
      entry_id: entryId,
      storage_path: path,
      width: photo.width,
      height: photo.height,
      taken_at: photo.takenAt,
      sort_order: sortOrder,
    })
    .select()
    .single();
  if (error) {
    await supabase.storage.from(MEDIA_BUCKET).remove([path]);
    throw error;
  }
  return data as JournalPhotoRow;
}

/** Removes a photo for both of you: its row, then its file. The database only lets its adder do this. */
export async function deleteJournalPhoto(photo: JournalPhotoRow): Promise<void> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.from('journal_photos').delete().eq('id', photo.id).select('id');
  if (error) {
    throw error;
  }
  if (!data || data.length === 0) {
    throw new Error('Only the person who added this photo can remove it.');
  }
  // The photo is gone from the journal either way. If the file could not be removed it only
  // takes up space, so that is not reported as a failure.
  await supabase.storage.from(MEDIA_BUCKET).remove([photo.storage_path]);
}

/** How long a link to a photo file works for, and when to ask for a new one. */
const LINK_LASTS_SECONDS = 24 * 60 * 60;
export const LINK_RENEW_AFTER_MS = 20 * 60 * 60 * 1000;

/**
 * Temporary links for showing photo files (the files are private, so each needs one).
 * Returns the links it could get, by storage path; a file that is missing is left out.
 */
export async function signPhotoPaths(paths: string[]): Promise<Record<string, string>> {
  const { data, error } = await requireSupabase().storage.from(MEDIA_BUCKET).createSignedUrls(paths, LINK_LASTS_SECONDS);
  if (error) {
    throw error;
  }
  const links: Record<string, string> = {};
  for (const item of data ?? []) {
    if (item.path && item.signedUrl && !item.error) {
      links[item.path] = item.signedUrl;
    }
  }
  return links;
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

export async function insertJournalComment(entryId: string, body: string): Promise<void> {
  const { error } = await requireSupabase().from('journal_comments').insert({ entry_id: entryId, body });
  if (error) {
    throw error;
  }
}

/** Removes a comment. The database only lets its author do this. */
export async function deleteJournalComment(id: string): Promise<void> {
  const { error } = await requireSupabase().from('journal_comments').delete().eq('id', id);
  if (error) {
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Wording
// ---------------------------------------------------------------------------

/**
 * What is on a day's page, as short pieces to join: "2 entries", "3 photos", "a note",
 * "2 comments", "1 to-do finished", "1 project finished". (`notes` is how many of the day's
 * entries have words.)
 */
export function pageSummary(page: {
  entries: number;
  photos: number;
  notes: number;
  comments: number;
  todos: number;
  projects?: number;
}): string[] {
  const parts: string[] = [];
  if (page.entries > 1) {
    parts.push(`${page.entries} entries`);
  }
  if (page.photos > 0) {
    parts.push(page.photos === 1 ? '1 photo' : `${page.photos} photos`);
  }
  if (page.notes > 0) {
    parts.push(page.notes === 1 ? 'a note' : `${page.notes} notes`);
  }
  if (page.comments > 0) {
    parts.push(page.comments === 1 ? '1 comment' : `${page.comments} comments`);
  }
  if (page.todos > 0) {
    parts.push(page.todos === 1 ? '1 to-do finished' : `${page.todos} to-dos finished`);
  }
  if (page.projects) {
    parts.push(page.projects === 1 ? '1 project finished' : `${page.projects} projects finished`);
  }
  return parts;
}
