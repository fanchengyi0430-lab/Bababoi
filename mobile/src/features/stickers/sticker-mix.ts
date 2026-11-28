/**
 * What falls behind the screens. Besides the app's seven drawings, the fall picks up what is in
 * the journal:
 *   - words: a note that mentions ramen brings out the ramen sticker (the words it knows are
 *     in `sticker-words.ts`), and an emoji typed in the journal falls as itself;
 *   - photos: favourite entries' photos fall as small round cut-outs.
 * Recent things come up more often than old ones. This file holds the working-out; nothing in
 * it touches the screen.
 */

import { type StickerName } from '@/components/ui/sticker';
import { type JournalPhotoRow } from '@/features/journal/journal';
import { WORD_STICKERS } from '@/features/stickers/sticker-words';
import { daysBetween, type DateKey } from '@/lib/dates';
import { pickByWeight } from '@/lib/random';

/** One thing that can fall: a drawing, an emoji on a white sticker, or a photo cut-out. */
export type StickerArt =
  | { kind: 'drawn'; name: StickerName }
  | { kind: 'emoji'; char: string }
  | { kind: 'photo'; photo: JournalPhotoRow };

/** Something written in the journal, and the day it belongs to. */
export type Mention = {
  text: string;
  /** Null when it has no day of its own. */
  date: DateKey | null;
  /** Counts this many times over: a favourite, or a special day that is nearly here. */
  boost?: number;
};

/** A photo that could fall, and how much it should. */
export type PhotoChoice = { photo: JournalPhotoRow; weight: number };

/** Everything the journal offers the fall, before any screen makes its own pick. */
export type StickerPool = {
  words: { key: string; art: StickerArt; weight: number }[];
  photos: PhotoChoice[];
};

export const EMPTY_POOL: StickerPool = { words: [], photos: [] };

// ---------------------------------------------------------------------------
// Finding stickers in words
// ---------------------------------------------------------------------------

/** Every word (or pair of words) the app knows, and the sticker it brings out. */
const KNOWN = new Map<string, StickerArt>();
for (const [sticker, words] of WORD_STICKERS) {
  const art: StickerArt = typeof sticker === 'string' ? { kind: 'emoji', char: sticker } : { kind: 'drawn', name: sticker.drawn };
  for (const word of words.split(',')) {
    const tidy = word.trim().toLowerCase();
    if (tidy !== '' && !KNOWN.has(tidy)) {
      KNOWN.set(tidy, art);
    }
  }
}

/** A word as written, then without a plural ending: "tacos" also tries "taco", "dishes" also "dish". */
function formsOf(word: string): string[] {
  const forms = [word];
  if (word.length > 3 && word.endsWith('s')) {
    forms.push(word.slice(0, -1));
    if (word.endsWith('es')) {
      forms.push(word.slice(0, -2));
    }
  }
  return forms;
}

/**
 * Finds emoji in text. Built with care: an older phone that does not understand the pattern
 * simply finds no emoji, instead of the app failing to start.
 */
let emojiPattern: RegExp | null = null;
try {
  const one = '\\p{Extended_Pictographic}\\uFE0F?\\p{Emoji_Modifier}?';
  emojiPattern = new RegExp(`${one}(?:\\u200D${one})*`, 'gu');
} catch {
  emojiPattern = null;
}

/** The first code point of the pictures proper; below it are signs like © and ™, which are not wanted. */
const FIRST_PICTURE = 0x231a;

export const artKey = (art: StickerArt) => (art.kind === 'drawn' ? `drawn-${art.name}` : art.kind === 'emoji' ? `emoji-${art.char}` : `photo-${art.photo.id}`);

/** The stickers a piece of text brings out, each once however often it is mentioned. */
export function stickersIn(text: string): StickerArt[] {
  const found = new Map<string, StickerArt>();
  const add = (art: StickerArt) => found.set(artKey(art), art);

  // Emoji typed in the text fall as themselves.
  if (emojiPattern) {
    for (const emoji of text.match(emojiPattern) ?? []) {
      if ((emoji.codePointAt(0) ?? 0) >= FIRST_PICTURE) {
        add({ kind: 'emoji', char: emoji });
      }
    }
  }

  // Words: small letters, apostrophes dropped ("valentine's" reads as "valentines"), split at anything that is not a letter or digit.
  const words = text
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^a-z0-9À-ɏ]+/)
    .filter(Boolean);

  for (let index = 0; index < words.length; index += 1) {
    // Two words together come first, so "hot dog" is a hot dog and not a dog.
    const next = words[index + 1];
    const pair = next ? formsOf(next).map((form) => KNOWN.get(`${words[index]} ${form}`)).find(Boolean) : undefined;
    if (pair) {
      add(pair);
      index += 1;
      continue;
    }
    const single = formsOf(words[index])
      .map((form) => KNOWN.get(form))
      .find(Boolean);
    if (single) {
      add(single);
    }
  }

  return [...found.values()];
}

// ---------------------------------------------------------------------------
// How much each one counts
// ---------------------------------------------------------------------------

/** Newer counts for more: this week four times over, this month twice, this year once, older half. */
function ageWeight(date: DateKey | null, today: DateKey): number {
  if (!date) {
    return 1;
  }
  const age = daysBetween(date, today);
  if (age <= 7) {
    return 4;
  }
  if (age <= 30) {
    return 2;
  }
  return age <= 365 ? 1 : 0.5;
}

/** Adds up what everything written in the journal brings out. */
export function wordPool(mentions: Mention[], today: DateKey): StickerPool['words'] {
  const totals = new Map<string, { art: StickerArt; total: number }>();
  for (const mention of mentions) {
    const weight = ageWeight(mention.date, today) * (mention.boost ?? 1);
    for (const art of stickersIn(mention.text)) {
      const key = artKey(art);
      const sofar = totals.get(key);
      if (sofar) {
        sofar.total += weight;
      } else {
        totals.set(key, { art, total: weight });
      }
    }
  }
  // The square root keeps one much-used word (or emoji) from crowding out all the others.
  return [...totals.entries()].map(([key, { art, total }]) => ({ key, art, weight: Math.sqrt(total) }));
}

// ---------------------------------------------------------------------------
// One screen's pick
// ---------------------------------------------------------------------------

/** What a place in the fall is for: always one of the drawings, or something from the journal's words or photos when there is any. */
export type SlotFill = 'drawn' | 'word' | 'photo';

/**
 * One screen's pick from the pool: for each place in the fall, what falls there, or null where
 * the place keeps its own drawing (it is a drawing's place, or the journal has nothing for it).
 * The same seed gives the same pick; another screen, with another seed, gets a different one.
 */
export function mixStickers(fills: readonly SlotFill[], pool: StickerPool, seed: number): (StickerArt | null)[] {
  const wordPlaces = fills.filter((fill) => fill === 'word').length;
  const photoPlaces = fills.filter((fill) => fill === 'photo').length;

  const words = pickByWeight(pool.words, wordPlaces, seed, (word) => word.key, (word) => word.weight).map((word) => word.art);
  const photos = pickByWeight(pool.photos, photoPlaces, seed, (choice) => choice.photo.id, (choice) => choice.weight).map(
    (choice): StickerArt => ({ kind: 'photo', photo: choice.photo }),
  );

  // Hand them out in order; a place left over keeps its own drawing.
  const waiting = { word: words, photo: photos };
  return fills.map((fill) => (fill === 'drawn' ? null : (waiting[fill].shift() ?? null)));
}
