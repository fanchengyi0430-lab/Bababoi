/**
 * A nudge: one of you presses the bell on a journal entry, a to-do or a project, and the other
 * gets a notification about it ("Robin nudged you"). The database words and sends it (see the
 * end of the notifications migration) and answers with what became of it.
 */

import { requireSupabase } from '@/lib/supabase';

/** The kinds of thing a nudge can be about. */
export type NudgeWhat = 'entry' | 'todo' | 'project';

/**
 * What became of a nudge.
 *   sent         it is on its way to your partner's phone
 *   too_soon     you nudged about this same thing less than a minute ago
 *   too_many     you have sent 30 nudges in the last hour
 *   alone        nobody else is in the space yet
 *   muted        your partner has switched nudges off
 *   unreachable  your partner has no phone signed up for notifications
 */
export type NudgeOutcome = 'sent' | 'too_soon' | 'too_many' | 'alone' | 'muted' | 'unreachable';

const OUTCOMES: readonly string[] = ['sent', 'too_soon', 'too_many', 'alone', 'muted', 'unreachable'];

/** Asks the database to nudge your partner about one thing. Throws if it could not be asked. */
export async function sendNudge(what: NudgeWhat, id: string): Promise<NudgeOutcome> {
  const { data, error } = await requireSupabase().rpc('nudge_partner', { p_what: what, p_id: id });
  if (error) {
    throw error;
  }
  if (typeof data !== 'string' || !OUTCOMES.includes(data)) {
    throw new Error('The nudge got an answer the app does not know.');
  }
  return data as NudgeOutcome;
}
