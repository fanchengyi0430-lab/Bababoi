import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { AppState } from 'react-native';

import { freshChannelName } from '@/lib/data/channel-name';
import { friendlyError } from '@/lib/errors';
import { requireSupabase } from '@/lib/supabase';

export type LiveRows<Row> = {
  rows: Row[];
  /** True until the first load has finished. */
  loading: boolean;
  /** A plain sentence when the last load failed, otherwise null. */
  error: string | null;
  /** Load again now. Call it after making a change so the screen updates without waiting. */
  refresh: () => void;
  /** Change the rows on screen straight away, ahead of the database (for instant-feeling taps). */
  setRows: Dispatch<SetStateAction<Row[]>>;
};

/**
 * Keeps one table's rows for the current space on screen and up to date.
 *
 * It loads the rows, then reloads whenever anything in that table changes (your partner adds
 * or edits something on their phone) and whenever the app comes back to the front.
 * The database only ever returns rows from your own space, so no "which space" filter is needed.
 *
 * @param table    table name, e.g. 'todos'
 * @param spaceId  the current space's id; pass null to stay idle (signed out, or preview mode)
 * @param order    columns to sort by, e.g. 'is_done.asc,created_at.desc'
 */
export function useLiveRows<Row>(table: string, spaceId: string | null, order: string): LiveRows<Row> {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Bumping this number asks for a reload.
  const [version, setVersion] = useState(0);

  // Load, and load again each time a reload is asked for.
  useEffect(() => {
    if (!spaceId) {
      return;
    }

    let superseded = false;

    (async () => {
      let query = requireSupabase().from(table).select('*');
      for (const part of order.split(',')) {
        const [column, direction] = part.split('.');
        query = query.order(column, { ascending: direction !== 'desc' });
      }
      const { data, error: loadError } = await query;

      // A newer load has started (or the screen has closed): drop this answer.
      if (superseded) {
        return;
      }
      if (loadError) {
        setError(friendlyError(loadError));
      } else {
        setRows((data ?? []) as Row[]);
        setError(null);
      }
      setLoading(false);
    })();

    return () => {
      superseded = true;
    };
  }, [table, spaceId, order, version]);

  // Ask for a reload when the table changes or the app returns to the front.
  useEffect(() => {
    if (!spaceId) {
      return;
    }

    const supabase = requireSupabase();
    const reload = () => setVersion((current) => current + 1);

    // No row filter here on purpose: the database's access rules already limit what this phone
    // is told about, and a filter would hide deletions (a deleted row no longer has a space).
    const channel = supabase
      .channel(freshChannelName(`live:${table}:${spaceId}`))
      .on('postgres_changes', { event: '*', schema: 'public', table }, reload)
      .subscribe();

    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        reload();
      }
    });

    return () => {
      supabase.removeChannel(channel);
      appState.remove();
    };
  }, [table, spaceId]);

  return {
    rows,
    loading: spaceId ? loading : false,
    error,
    refresh: () => setVersion((current) => current + 1),
    setRows,
  };
}
