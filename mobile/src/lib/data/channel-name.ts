let opened = 0;

/**
 * A live-updates channel name that nothing else is using.
 *
 * The backend client hands back the *same* channel when asked for a name it already has, and a
 * channel that is still closing cannot be listened on again. So every subscription gets a name
 * of its own, which keeps re-subscribing (a screen reopening, a code reload) from tripping over
 * the previous one.
 */
export function freshChannelName(prefix: string): string {
  opened += 1;
  return `${prefix}:${opened}`;
}
