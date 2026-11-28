import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { LINK_RENEW_AFTER_MS, signPhotoPaths } from '@/features/journal/journal';

type Link = {
  url: string;
  /** When it was fetched (milliseconds), to know when it needs renewing. */
  at: number;
};

/**
 * Keeps a temporary link for each photo file, so the photos can be shown. (The files are
 * private: only a signed-in member of the space can get a link, and a link stops working after
 * a day.) Links are fetched for photos that have none, and renewed when they are getting old.
 *
 * @param paths    the storage paths of the photos to show
 * @param enabled  false while there is no backend to ask (signed out, or previewing)
 * @returns        a storage path's link, or null while it is still being fetched
 */
export function usePhotoLinks(paths: string[], enabled: boolean): (path: string) => string | null {
  const [links, setLinks] = useState<Record<string, Link>>({});
  // Bumped when the app returns to the front, to check for links that have grown old.
  const [wake, setWake] = useState(0);
  const asking = useRef(new Set<string>());

  // One string for the whole list, so the effect below runs only when the list really changes.
  const key = paths.join('\n');

  useEffect(() => {
    if (!enabled || key === '') {
      return;
    }
    const now = Date.now();
    const wanted = key.split('\n').filter((path) => {
      const link = links[path];
      return (!link || now - link.at > LINK_RENEW_AFTER_MS) && !asking.current.has(path);
    });
    if (wanted.length === 0) {
      return;
    }

    const inFlight = asking.current;
    wanted.forEach((path) => inFlight.add(path));
    signPhotoPaths(wanted)
      .then((found) => {
        const at = Date.now();
        setLinks((current) => {
          const next = { ...current };
          for (const [path, url] of Object.entries(found)) {
            next[path] = { url, at };
          }
          return next;
        });
      })
      // No connection right now: the photos stay as placeholders until the next try.
      .catch(() => undefined)
      .finally(() => wanted.forEach((path) => inFlight.delete(path)));
  }, [enabled, key, links, wake]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setWake((count) => count + 1);
      }
    });
    return () => appState.remove();
  }, [enabled]);

  return (path) => links[path]?.url ?? null;
}
