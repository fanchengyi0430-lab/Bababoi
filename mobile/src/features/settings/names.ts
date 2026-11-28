/** Renaming: the shared space, and yourself. */

import { requireSupabase } from '@/lib/supabase';

/** Names are capped at this many characters by the database. */
export const NAME_MAX_LENGTH = 60;

/** Renames the shared space. Either member may do this. */
export async function renameSpace(spaceId: string, name: string): Promise<void> {
  const { data, error } = await requireSupabase().from('couples').update({ name }).eq('id', spaceId).select('id');
  if (error) {
    throw error;
  }
  // The database answers "nothing changed" rather than an error when it will not let you.
  if (!data || data.length === 0) {
    throw new Error('That name could not be saved. Please try again.');
  }
}

/** Changes your own name. (Nobody can change someone else's: the database only allows your own.) */
export async function renameYourself(userId: string, displayName: string): Promise<void> {
  const { data, error } = await requireSupabase()
    .from('profiles')
    .update({ display_name: displayName })
    .eq('id', userId)
    .select('id');
  if (error) {
    throw error;
  }
  if (!data || data.length === 0) {
    throw new Error('That name could not be saved. Please try again.');
  }
}
