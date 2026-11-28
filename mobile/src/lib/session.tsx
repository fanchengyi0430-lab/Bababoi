/**
 * Who is using the app and which couple space they belong to.
 *
 * Everything else reads `status` from here, and the root layout uses it to decide which
 * group of screens is reachable:
 *
 *   loading      still finding out (the splash screen stays up)
 *   unconfigured no backend connected yet             -> sign-in screen, with a preview offer
 *   preview      looking around without a backend     -> tabs, with nothing in them
 *   signedOut    backend connected, nobody signed in  -> sign-in / sign-up
 *   needsSpace   signed in, not in a space yet        -> create or join a space
 *   ready        signed in and in a space             -> tabs
 */

import { type Session } from '@supabase/supabase-js';
import { createContext, use, useEffect, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';

import { freshChannelName } from '@/lib/data/channel-name';
import { friendlyError } from '@/lib/errors';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export type SessionStatus = 'loading' | 'unconfigured' | 'preview' | 'signedOut' | 'needsSpace' | 'ready';

export type Space = {
  id: string;
  name: string;
  /** The code a partner types to join. Only useful while the space has one member. */
  inviteCode: string;
};

export type Member = {
  id: string;
  displayName: string;
};

type SessionValue = {
  status: SessionStatus;
  /** The signed-in person's id, or null when signed out or previewing. */
  userId: string | null;
  space: Space | null;
  /** Everyone in the space, including the signed-in person. */
  members: Member[];
  /** Why the space could not be loaded, if it could not. */
  spaceError: string | null;
  /** Re-read the space from the backend, e.g. right after creating or joining one. */
  refreshSpace: () => Promise<void>;
  /** Look around the app without a backend. Only offered while unconfigured. */
  enterPreview: () => void;
  /** Sign out, or leave the preview. */
  signOut: () => Promise<void>;
};

type SpaceState = {
  /** The user id this result belongs to, so a stale result is never shown for a different person. */
  forUserId: string;
  space: Space | null;
  members: Member[];
  error: string | null;
};

const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = use(SessionContext);
  if (!value) {
    throw new Error('useSession must be used inside <SessionProvider>');
  }
  return value;
}

export function SessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoaded, setAuthLoaded] = useState(!isSupabaseConfigured);
  const [spaceState, setSpaceState] = useState<SpaceState | null>(null);
  const [previewing, setPreviewing] = useState(false);

  const userId = session?.user.id ?? null;

  // Track sign-in state. The backend client emits the stored session on subscribe, then every change.
  useEffect(() => {
    if (!supabase) {
      return;
    }
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthLoaded(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Whenever a different person is signed in, find their space.
  useEffect(() => {
    if (!userId) {
      return;
    }
    let cancelled = false;
    loadSpace(userId).then((result) => {
      if (!cancelled) {
        setSpaceState(result);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const currentSpace = spaceState && spaceState.forUserId === userId ? spaceState : null;
  const spaceId = currentSpace?.space?.id ?? null;

  // Once in a space, keep its name and its members' names fresh: re-read them when someone joins
  // or leaves, and whenever the app comes back to the front (which is how a name your partner
  // changed on their phone reaches yours).
  useEffect(() => {
    if (!supabase || !userId || !spaceId) {
      return;
    }
    const client = supabase;
    let cancelled = false;

    const reload = () => {
      loadSpace(userId).then((result) => {
        if (!cancelled) {
          setSpaceState((previous) => keepSpaceOnError(previous, result));
        }
      });
    };

    const channel = client
      .channel(freshChannelName(`space:${spaceId}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'couple_members' }, reload)
      .subscribe();

    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        reload();
      }
    });

    return () => {
      cancelled = true;
      appState.remove();
      client.removeChannel(channel);
    };
  }, [userId, spaceId]);

  let status: SessionStatus;
  if (!isSupabaseConfigured) {
    status = previewing ? 'preview' : 'unconfigured';
  } else if (!authLoaded) {
    status = 'loading';
  } else if (!userId) {
    status = 'signedOut';
  } else if (!currentSpace) {
    status = 'loading';
  } else {
    status = currentSpace.space ? 'ready' : 'needsSpace';
  }

  const value: SessionValue = {
    status,
    userId,
    space: currentSpace?.space ?? null,
    members: currentSpace?.members ?? [],
    spaceError: currentSpace?.error ?? null,
    refreshSpace: async () => {
      if (userId) {
        const result = await loadSpace(userId);
        setSpaceState((previous) => keepSpaceOnError(previous, result));
      }
    },
    enterPreview: () => setPreviewing(true),
    signOut: async () => {
      setPreviewing(false);
      if (supabase) {
        const { error } = await supabase.auth.signOut();
        if (error) {
          throw error;
        }
      }
    },
  };

  return <SessionContext value={value}>{children}</SessionContext>;
}

/**
 * Picks what to show after re-reading the space. A re-read that failed (no signal, say) must not
 * throw away a space that is already on screen: that would bounce the person out to the
 * create-or-join step. So a failed re-read keeps what was there; anything else replaces it.
 */
function keepSpaceOnError(previous: SpaceState | null, next: SpaceState): SpaceState {
  if (next.error && previous?.space && previous.forUserId === next.forUserId) {
    return previous;
  }
  return next;
}

/** Reads the space the given person belongs to, and its members. Never throws: failures come back in `error`. */
async function loadSpace(userId: string): Promise<SpaceState> {
  const empty: SpaceState = { forUserId: userId, space: null, members: [], error: null };
  if (!supabase) {
    return empty;
  }

  const membership = await supabase
    .from('couple_members')
    .select('couple:couples(id, name, invite_code)')
    .eq('user_id', userId)
    .maybeSingle();

  if (membership.error) {
    return { ...empty, error: friendlyError(membership.error) };
  }

  const couple = membership.data?.couple as unknown as { id: string; name: string; invite_code: string } | null;
  if (!couple) {
    return empty;
  }

  const space: Space = { id: couple.id, name: couple.name, inviteCode: couple.invite_code };

  const memberRows = await supabase
    .from('couple_members')
    .select('profile:profiles(id, display_name)')
    .eq('couple_id', couple.id)
    .order('joined_at');

  if (memberRows.error) {
    return { ...empty, space, error: friendlyError(memberRows.error) };
  }

  const members = (memberRows.data ?? [])
    .map((row) => row.profile as unknown as { id: string; display_name: string } | null)
    .filter((profile) => profile !== null)
    .map((profile) => ({ id: profile.id, displayName: profile.display_name }));

  return { forUserId: userId, space, members, error: null };
}
