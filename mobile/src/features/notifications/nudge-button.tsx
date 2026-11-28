import { useEffect, useState } from 'react';

import { IconButton } from '@/components/ui/icon-button';
import { useToast } from '@/components/ui/toast';
import { CAN_BE_REACHED, ON_A_PHONE } from '@/features/notifications/notifications';
import { sendNudge, type NudgeOutcome, type NudgeWhat } from '@/features/notifications/nudge';
import { friendlyError } from '@/lib/errors';
import { usePeople } from '@/lib/people';
import { useSession } from '@/lib/session';
import { capital } from '@/lib/text';

/** How long the bell stays rung after a nudge has gone: as long as the database holds the same nudge back. */
const RUNG_MS = 60_000;

type NudgeButtonProps = {
  what: NudgeWhat;
  /** Which entry, to-do or project. */
  id: string;
  /** What it is, in words, for screen readers: "this entry", or a to-do's title. */
  about: string;
  size?: number;
};

/**
 * The bell: sends your partner a notification about this one thing, to point them at it. What
 * became of the nudge is said in a short message at the bottom of the screen. Shows nothing
 * until a partner has joined.
 */
export function NudgeButton({ what, id, about, size = 32 }: NudgeButtonProps) {
  const { status } = useSession();
  const { partnerName, hasPartner } = usePeople();
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const [rung, setRung] = useState(false);

  useEffect(() => {
    if (!rung) {
      return;
    }
    const timer = setTimeout(() => setRung(false), RUNG_MS);
    return () => clearTimeout(timer);
  }, [rung]);

  if (!hasPartner) {
    return null;
  }

  async function nudge() {
    // Looking around: there is nobody to send to.
    if (status === 'preview') {
      setRung(true);
      toast.say(`In the real app, ${partnerName} would get a notification about this.`, 'nudged');
      return;
    }

    setSending(true);
    try {
      const outcome = await sendNudge(what, id);
      if (outcome === 'sent') {
        setRung(true);
      }
      toast.say(sentenceFor(outcome, partnerName), outcome === 'sent' ? 'nudged' : 'nudge');
    } catch (error) {
      toast.say(friendlyError(error), 'warning');
    } finally {
      setSending(false);
    }
  }

  return (
    <IconButton
      icon={rung ? 'nudged' : 'nudge'}
      iconColor={rung ? 'accent' : undefined}
      label={`Nudge ${partnerName} about ${about}`}
      size={size}
      onPress={nudge}
      loading={sending}
    />
  );
}

/** What became of the nudge, as a sentence. */
function sentenceFor(outcome: NudgeOutcome, partnerName: string): string {
  switch (outcome) {
    case 'sent':
      return `A nudge is on its way to ${partnerName}.`;
    case 'too_soon':
      return `You nudged ${partnerName} about this a moment ago. Give it a minute.`;
    case 'too_many':
      return 'That is 30 nudges in an hour. Give it a little while.';
    case 'alone':
      return 'Nudges start once your partner has joined.';
    case 'muted':
      return `${capital(partnerName)} has nudges switched off, so nothing was sent.`;
    case 'unreachable':
      // Expo Go on Android cannot be reached at all, so the partner's copy cannot be either.
      return ON_A_PHONE && !CAN_BE_REACHED
        ? 'Nothing was sent: nudges cannot reach Expo Go. They start once Bababoi is installed as its own app.'
        : `Nothing was sent: ${partnerName} has no phone signed up for notifications yet.`;
  }
}
