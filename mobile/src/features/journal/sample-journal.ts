/**
 * A few journal entries for preview mode (looking around with no backend). The "photos" are small
 * drawings made here, so the preview needs no picture files and no internet.
 */

import { type JournalCommentRow, type JournalEntryRow, type JournalPhotoRow } from '@/features/journal/journal';
import { addDays, todayKey, type DateKey } from '@/lib/dates';
import { PREVIEW_ME, PREVIEW_PARTNER } from '@/lib/people';

export type SampleJournal = {
  entries: JournalEntryRow[];
  photos: JournalPhotoRow[];
  comments: JournalCommentRow[];
  /** What to show for each sample photo, by its storage path. */
  links: Record<string, string>;
};

let count = 0;
const nextId = (kind: string) => `sample-${kind}-${(count += 1)}`;

/** A moment `minutesAgo` minutes before the app was opened. */
const timeAgo = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();

const HOUR = 60;
const DAY = 24 * HOUR;

type Scene = {
  /** Sky colours, top and bottom. */
  sky: [string, string];
  sun: string;
  /** The far and the near hill. */
  hills: [string, string];
  width: number;
  height: number;
};

/** A little landscape drawing, as an address an image can show directly. */
function drawing({ sky, sun, hills, width: w, height: h }: Scene): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient></defs>` +
    `<rect width="${w}" height="${h}" fill="url(#s)"/>` +
    `<circle cx="${w * 0.72}" cy="${h * 0.3}" r="${Math.min(w, h) * 0.13}" fill="${sun}"/>` +
    `<path d="M0 ${h * 0.7} Q ${w * 0.25} ${h * 0.42} ${w * 0.5} ${h * 0.66} T ${w} ${h * 0.56} V ${h} H 0 Z" fill="${hills[0]}"/>` +
    `<path d="M0 ${h * 0.86} Q ${w * 0.3} ${h * 0.64} ${w * 0.6} ${h * 0.82} T ${w} ${h * 0.76} V ${h} H 0 Z" fill="${hills[1]}"/>` +
    `</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const SCENES = {
  sunset: { sky: ['#FF9EC0', '#FFE3B0'], sun: '#FFF4D6', hills: ['#B58BE0', '#6E4FB8'], width: 1200, height: 900 },
  lake: { sky: ['#9CCBFF', '#E3F2FF'], sun: '#FFFFFF', hills: ['#7FCFA8', '#2F8F68'], width: 1200, height: 900 },
  morning: { sky: ['#FFD97A', '#FFEFD0'], sun: '#FFFFFF', hills: ['#FFB695', '#D9683A'], width: 900, height: 1200 },
  night: { sky: ['#2B2350', '#6A4FA8'], sun: '#FFF1B8', hills: ['#3F3470', '#221A45'], width: 900, height: 1200 },
  meadow: { sky: ['#BDEBD6', '#F4FFF8'], sun: '#FFE38A', hills: ['#8FD77F', '#3F9A4A'], width: 1200, height: 900 },
  candy: { sky: ['#E6DCFF', '#FFD3E2'], sun: '#FFFFFF', hills: ['#FF9EC0', '#C2255C'], width: 1000, height: 1000 },
} satisfies Record<string, Scene>;

/** One of the sample drawings, for other parts of the preview that need a "photo". */
export function sampleDrawing(scene: keyof typeof SCENES): string {
  return drawing(SCENES[scene]);
}

/** Builds the sample entries. Called once, when the preview starts. */
export function buildSampleJournal(): SampleJournal {
  const today = todayKey();
  const journal: SampleJournal = { entries: [], photos: [], comments: [], links: {} };

  type Marks = {
    /** Whose hearts are on, in the order they were switched on. Two means it is a favourite. */
    hearts?: string[];
    /** Who has asked for the entry to be removed. */
    removalAskedBy?: string;
  };

  function entry(
    date: DateKey,
    body: string,
    startedBy: string,
    lastEditedBy: string,
    minutesAgo: number,
    { hearts = [], removalAskedBy }: Marks = {},
  ): JournalEntryRow {
    const at = timeAgo(minutesAgo);
    const row: JournalEntryRow = {
      id: nextId('entry'),
      couple_id: 'preview',
      entry_date: date,
      body,
      revision: body === '' ? 0 : 1,
      created_by: startedBy,
      updated_by: lastEditedBy,
      created_at: at,
      updated_at: at,
      favourite_asked_by: hearts[0] ?? null,
      favourite_asked_at: hearts[0] ? timeAgo(minutesAgo - 20) : null,
      favourite_agreed_by: hearts[1] ?? null,
      favourite_agreed_at: hearts[1] ? timeAgo(minutesAgo - 40) : null,
      removal_asked_by: removalAskedBy ?? null,
      removal_asked_at: removalAskedBy ? timeAgo(minutesAgo - 60) : null,
    };
    journal.entries.push(row);
    return row;
  }

  function photo(of: JournalEntryRow, scene: keyof typeof SCENES, by: string, minutesAgo: number) {
    const id = nextId('photo');
    const path = `preview/journal/${of.id}/${id}.svg`;
    const order = journal.photos.filter((other) => other.entry_id === of.id).length;
    journal.links[path] = drawing(SCENES[scene]);
    journal.photos.push({
      id,
      couple_id: 'preview',
      entry_id: of.id,
      storage_path: path,
      width: SCENES[scene].width,
      height: SCENES[scene].height,
      taken_at: timeAgo(minutesAgo + 30),
      sort_order: order,
      created_by: by,
      created_at: timeAgo(minutesAgo),
    });
  }

  function comment(on: JournalEntryRow, body: string, by: string, minutesAgo: number) {
    journal.comments.push({
      id: nextId('comment'),
      couple_id: 'preview',
      entry_id: on.id,
      body,
      created_by: by,
      created_at: timeAgo(minutesAgo),
    });
  }

  // Yesterday has two entries: a favourite, and one your partner's heart is waiting on.
  const lakeWalk = entry(
    addDays(today, -1),
    'Walked the whole lake loop with the dog, then ice cream on the way home. The new pistachio place is a keeper.',
    PREVIEW_PARTNER,
    PREVIEW_ME,
    27 * HOUR,
    { hearts: [PREVIEW_PARTNER, PREVIEW_ME] },
  );
  photo(lakeWalk, 'lake', PREVIEW_PARTNER, 27 * HOUR);
  photo(lakeWalk, 'sunset', PREVIEW_ME, 26 * HOUR);
  photo(lakeWalk, 'meadow', PREVIEW_ME, 26 * HOUR - 5);
  comment(lakeWalk, 'Best day in ages.', PREVIEW_PARTNER, 21 * HOUR);
  comment(lakeWalk, 'Same. Again next weekend?', PREVIEW_ME, 20 * HOUR);

  const steakNight = entry(
    addDays(today, -1),
    'Steak night was a success. Next time: less salt, more garlic.',
    PREVIEW_ME,
    PREVIEW_ME,
    22 * HOUR,
    { hearts: [PREVIEW_PARTNER] },
  );
  photo(steakNight, 'candy', PREVIEW_ME, 22 * HOUR);
  photo(steakNight, 'night', PREVIEW_PARTNER, 22 * HOUR - 10);

  // Your own heart is on here, waiting for your partner's.
  const filmNight = entry(addDays(today, -3), 'Film night. It really was that bad.', PREVIEW_ME, PREVIEW_ME, 3 * DAY, {
    hearts: [PREVIEW_ME],
  });
  photo(filmNight, 'night', PREVIEW_ME, 3 * DAY);

  const quiet = entry(
    addDays(today, -6),
    'A quiet one. Cooked together, played UNO until late. You won four in a row and I am still not over it.',
    PREVIEW_ME,
    PREVIEW_ME,
    6 * DAY,
  );
  comment(quiet, 'Five in a row, actually.', PREVIEW_PARTNER, 6 * DAY - 2 * HOUR);

  // Your partner has asked to remove this one: it waits for your answer.
  const busStop = entry(addDays(today, -6), '', PREVIEW_PARTNER, PREVIEW_PARTNER, 6 * DAY - 4 * HOUR, {
    removalAskedBy: PREVIEW_PARTNER,
  });
  photo(busStop, 'morning', PREVIEW_PARTNER, 6 * DAY - 4 * HOUR);
  comment(busStop, 'Added this one by accident, sorry!', PREVIEW_PARTNER, 6 * DAY - 4 * HOUR + 5);

  const hike = entry(addDays(today, -12), 'First proper hike of the season.', PREVIEW_PARTNER, PREVIEW_PARTNER, 12 * DAY, {
    hearts: [PREVIEW_ME, PREVIEW_PARTNER],
  });
  photo(hike, 'morning', PREVIEW_PARTNER, 12 * DAY);
  photo(hike, 'meadow', PREVIEW_ME, 12 * DAY - 3 * HOUR);

  return journal;
}
