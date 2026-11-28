import { useState } from 'react';

import { type PreparedPhoto } from '@/features/journal/journal';
import { pickPhotos } from '@/features/journal/pick-photos';
import { friendlyError } from '@/lib/errors';

/** What adding photos is doing right now: getting the picked photos ready, or uploading them. */
type Progress = 'preparing' | { done: number; of: number };

/**
 * Picking photos from the phone and sending them somewhere (a new entry, or one that exists),
 * with the words to show while that runs and a plain sentence if it fails.
 */
export function usePhotoAdding() {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  /** Opens the photo picker, then hands what was picked to `send`. */
  async function add(send: (picked: PreparedPhoto[], onProgress: (done: number) => void) => Promise<void>) {
    if (progress) {
      return;
    }
    setProblem(null);
    setProgress('preparing');
    try {
      const picked = await pickPhotos();
      if (picked.length > 0) {
        setProgress({ done: 0, of: picked.length });
        await send(picked, (done) => setProgress({ done, of: picked.length }));
      }
    } catch (error) {
      setProblem(friendlyError(error));
    } finally {
      setProgress(null);
    }
  }

  return {
    add,
    busy: progress !== null,
    /** "Adding 2 of 5…" while it runs, otherwise null. */
    progressText:
      progress === null
        ? null
        : progress === 'preparing'
          ? 'Getting your photos ready…'
          : `Adding ${Math.min(progress.done + 1, progress.of)} of ${progress.of}…`,
    problem,
  };
}
