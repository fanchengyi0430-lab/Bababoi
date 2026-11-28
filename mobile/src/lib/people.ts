/**
 * The two people in the space, as the screens talk about them: "you" and your partner's name,
 * and each person's own colour. Shared by every part of the app that says who did something.
 */

import { type AccentName } from '@/constants/theme';
import { useSession } from '@/lib/session';

/** Stand-ins for the two people while previewing (no backend, nobody signed in). */
export const PREVIEW_ME = 'preview-you';
export const PREVIEW_PARTNER = 'preview-partner';

export type People = {
  /** The person using this phone ("you" in the wording). A stand-in while previewing. */
  meId: string | null;
  /** "you", the partner's name, or null when nobody is recorded. */
  nameOf: (personId: string | null) => string | null;
  /** The partner's name, for sentences like "Waiting for Ben". */
  partnerName: string;
  /** False until a second person has joined. */
  hasPartner: boolean;
  /** Each person's own colour. The same person has the same colour on both phones. */
  myTint: AccentName;
  partnerTint: AccentName;
};

export function usePeople(): People {
  const { status, userId, members } = useSession();
  const preview = status === 'preview';

  const meId = preview ? PREVIEW_ME : userId;
  const partner = members.find((member) => member.id !== userId);
  const partnerName = partner?.displayName?.trim() || 'your partner';

  // Members come in the order they joined: the first is pink, the second lilac.
  const myTint: AccentName = members.findIndex((member) => member.id === userId) === 1 ? 'lilac' : 'pink';

  return {
    meId,
    nameOf: (personId) => (!personId ? null : personId === meId ? 'you' : partnerName),
    partnerName,
    hasPartner: preview || members.length > 1,
    myTint,
    partnerTint: myTint === 'pink' ? 'lilac' : 'pink',
  };
}
