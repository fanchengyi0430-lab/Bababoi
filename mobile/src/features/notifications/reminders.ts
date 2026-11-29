/**
 * Reminders: the notifications this phone sets for itself, from what it already knows.
 *
 *   Special days   the morning before ("Tomorrow: Robin's birthday") and the morning of it
 *   To-dos due     the morning of the due date, for a to-do with an exact day
 *
 * Each phone sets its own, so you both get them. They are worked out afresh whenever the app is
 * open and something they depend on changes; the phone then shows them at their time whether
 * the app is open or not. Holidays are not reminded of: only your own special days.
 */

import './quiet-expo-go';

import * as Notifications from 'expo-notifications';

import { prepareChannels, REMINDER_CHANNEL, type NotificationSettings } from '@/features/notifications/notifications';
import { type Occasion } from '@/features/special-days/special-days';
import { type TodoRow } from '@/features/todos/todos';
import { addDays, fromDateKey, type DateKey } from '@/lib/dates';

/** The hour of the morning a reminder comes, on the phone's own clock. */
const REMINDER_HOUR = 9;
/** How far ahead reminders are set. Opening the app within this many days keeps them coming. */
export const REMINDER_DAYS_AHEAD = 60;
/** The most reminders kept waiting on the phone at once (the soonest ones). */
const MOST_REMINDERS = 40;

export type Reminder = {
  /** The same reminder always has the same id, so setting it twice leaves one. */
  id: string;
  at: Date;
  title: string;
  body: string;
  /** The page it opens when tapped. */
  url: string;
};

function morningOf(day: DateKey): Date {
  const morning = fromDateKey(day);
  morning.setHours(REMINDER_HOUR, 0, 0, 0);
  return morning;
}

/** "turns 28" → "Turns 28." */
function sentence(words: string): string {
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}.`;
}

/**
 * Every reminder from today on, soonest first. Ones whose time has already passed today are
 * still in the list; `syncReminders` leaves those out when it sets them.
 *   occasions  what the calendar holds from today to `REMINDER_DAYS_AHEAD` days on
 *   todos      the to-dos that are not finished
 */
export function remindersFor(occasions: Occasion[], todos: TodoRow[], settings: NotificationSettings, today: DateKey): Reminder[] {
  const reminders: Reminder[] = [];

  if (settings.special_days) {
    for (const occasion of occasions) {
      // A holiday has no row of its own.
      if (!occasion.row) {
        continue;
      }
      const body = occasion.detail ? sentence(occasion.detail) : 'One of your special days.';
      reminders.push({
        id: `special-${occasion.row.id}-${occasion.date}`,
        at: morningOf(occasion.date),
        title: `Today: ${occasion.name}`,
        body,
        url: `/day/${occasion.date}`,
      });
      reminders.push({
        id: `special-eve-${occasion.row.id}-${occasion.date}`,
        at: morningOf(addDays(occasion.date, -1)),
        title: `Tomorrow: ${occasion.name}`,
        body,
        url: '/journal',
      });
    }
  }

  if (settings.due_dates) {
    const last = addDays(today, REMINDER_DAYS_AHEAD);
    for (const todo of todos) {
      if (todo.due_precision !== 'day' || !todo.due_date || todo.due_date < today || todo.due_date > last) {
        continue;
      }
      reminders.push({
        id: `due-${todo.id}-${todo.due_date}`,
        at: morningOf(todo.due_date),
        title: 'Due today',
        body: todo.title,
        url: '/lists',
      });
    }
  }

  return reminders.sort((a, b) => a.at.getTime() - b.at.getTime() || a.id.localeCompare(b.id));
}

/** Changes whenever a reminder is added, dropped, moved or reworded. */
export function signatureOf(reminders: Reminder[]): string {
  return reminders.map((reminder) => `${reminder.id}|${reminder.at.getTime()}|${reminder.title}|${reminder.body}`).join('\n');
}

// One change at a time, in the order they were asked for.
let queue: Promise<void> = Promise.resolve();
// What is waiting on the phone now, as far as this run of the app knows.
let waiting: string | null = null;

/**
 * Makes the reminders waiting on the phone exactly these (an empty list clears them). Does
 * nothing when they already are. Never throws: a reminder that cannot be set is not worth
 * interrupting anything for.
 */
export function syncReminders(reminders: Reminder[]): Promise<void> {
  queue = queue.then(async () => {
    const now = Date.now();
    const coming = reminders.filter((reminder) => reminder.at.getTime() > now).slice(0, MOST_REMINDERS);
    const signature = signatureOf(coming);
    if (signature === waiting) {
      return;
    }

    try {
      // Everything this app has waiting is a reminder, so clearing all of them clears only those.
      // Where the channel could not be made (Expo Go), name none: Android then uses its general one.
      const channelId = (await prepareChannels()) ? REMINDER_CHANNEL : undefined;
      await Notifications.cancelAllScheduledNotificationsAsync();
      for (const reminder of coming) {
        await Notifications.scheduleNotificationAsync({
          identifier: reminder.id,
          content: { title: reminder.title, body: reminder.body, data: { url: reminder.url, kind: 'reminder' } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: reminder.at, channelId },
        });
      }
      waiting = signature;
    } catch {
      // Unknown what is waiting now; the next call starts over.
      waiting = null;
    }
  });
  return queue;
}
