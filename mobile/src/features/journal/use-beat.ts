import { useEffect, useState } from 'react';

/**
 * The clock that turns a set of photos, one after another, wherever a small box stands for
 * several photos: a day on the calendar, the pick on Home's idea card. A photo stays up for
 * `BEATS_PER_PHOTO` beats, which makes about four seconds. Change the pace here and it changes
 * everywhere.
 */
export const BEAT_MS = 700;
export const BEATS_PER_PHOTO = 6;
/** How long one photo takes to fade into the next. */
export const FADE_MS = 600;

/** Counts up while `running`, one step every beat. */
export function useBeat(running: boolean): number {
  const [beat, setBeat] = useState(0);

  useEffect(() => {
    if (!running) {
      return;
    }
    const timer = setInterval(() => setBeat((current) => current + 1), BEAT_MS);
    return () => clearInterval(timer);
  }, [running]);

  return beat;
}

/**
 * Which of `count` photos is up at a given beat. `offset` (in beats) lets boxes that share a
 * clock change at different moments instead of all at once.
 */
export function photoAtBeat(beat: number, count: number, offset = 0): number {
  return count > 1 ? Math.floor((beat + offset) / BEATS_PER_PHOTO) % count : 0;
}
