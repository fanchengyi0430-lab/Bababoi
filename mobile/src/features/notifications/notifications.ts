/**
 * Notifications: the kinds there are, each person's switches, and the calls to the phone and to
 * the database.
 *
 * There are two sorts:
 *   - From your partner. When one of you does something, the database words a message and has it
 *     sent to the other's phone, app open or not (see the notifications migration). A phone can
 *     be reached this way once it has handed the database its "push token".
 *     A nudge is one of these that your partner sends by hand, by pressing the bell on something
 *     (see `nudge.ts`).
 *   - Reminders. The phone sets these for itself, from what it already knows: the morning of a
 *     special day, the morning a to-do is due (see `reminders.ts`). They need no connection.
 *
 * Nothing here touches the screen; `notifications-provider.tsx` puts it to work.
 */

import './quiet-expo-go';

import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Linking, Platform } from 'react-native';

import { requireSupabase } from '@/lib/supabase';

// ---------------------------------------------------------------------------
// The kinds, and each person's switches
// ---------------------------------------------------------------------------

/** The names are the columns of the `notification_settings` table. */
export type NotificationKind = 'waiting' | 'journal' | 'todos' | 'projects' | 'nudges' | 'special_days' | 'due_dates';

export type NotificationSettings = Record<NotificationKind, boolean>;

/** What someone who has never changed a switch gets. */
export const EVERYTHING_ON: NotificationSettings = {
  waiting: true,
  journal: true,
  todos: true,
  projects: true,
  nudges: true,
  special_days: true,
  due_dates: true,
};

export type KindInfo = { kind: NotificationKind; title: string; about: string };

/** Sent by the database when your partner does something. The wording of each is in the notifications migration. */
export const FROM_YOUR_PARTNER: KindInfo[] = [
  { kind: 'waiting', title: 'Waiting for you', about: 'A tick, a heart or a request to remove that needs your answer.' },
  { kind: 'journal', title: 'Journal', about: 'A new entry, a comment, a new favourite.' },
  { kind: 'todos', title: 'To-dos', about: 'A new to-do, a comment, one you finished together.' },
  { kind: 'projects', title: 'Projects', about: 'A new project, an update, one you finished together.' },
  { kind: 'nudges', title: 'Nudges', about: 'Your partner pressed the bell on an entry, a to-do or a project to point you at it.' },
];

/** Set by this phone for itself. When each one comes is in `reminders.ts`. */
export const REMINDERS: KindInfo[] = [
  { kind: 'special_days', title: 'Special days', about: 'The morning before each of your special days, and the morning of it.' },
  { kind: 'due_dates', title: 'To-dos due', about: 'The morning of a to-do’s due date, when it has an exact day.' },
];

const SETTING_COLUMNS = 'waiting, journal, todos, projects, nudges, special_days, due_dates';

function settingsFrom(row: Partial<NotificationSettings> | null): NotificationSettings {
  return {
    waiting: row?.waiting ?? true,
    journal: row?.journal ?? true,
    todos: row?.todos ?? true,
    projects: row?.projects ?? true,
    nudges: row?.nudges ?? true,
    special_days: row?.special_days ?? true,
    due_dates: row?.due_dates ?? true,
  };
}

/** A person's switches. Someone with no row yet has everything on. */
export async function loadSettings(userId: string): Promise<NotificationSettings> {
  const { data, error } = await requireSupabase()
    .from('notification_settings')
    .select(SETTING_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    throw error;
  }
  return settingsFrom(data as Partial<NotificationSettings> | null);
}

/** Switches one kind on or off for the person signed in. Returns their switches as saved. */
export async function saveSetting(kind: NotificationKind, on: boolean): Promise<NotificationSettings> {
  const { data, error } = await requireSupabase().rpc('set_notification_setting', { p_kind: kind, p_on: on });
  if (error) {
    throw error;
  }
  return settingsFrom(data as Partial<NotificationSettings> | null);
}

// ---------------------------------------------------------------------------
// This phone
// ---------------------------------------------------------------------------

/** A browser page cannot be notified; only the phone app can. */
export const ON_A_PHONE = Platform.OS === 'android' || Platform.OS === 'ios';

/**
 * Whether notifications from your partner can reach this copy of the app. They cannot reach
 * Expo Go on Android (reminders still work there); they can once Bababoi is installed as its
 * own app.
 */
export const CAN_BE_REACHED = ON_A_PHONE && !(Platform.OS === 'android' && isRunningInExpoGo());

/** Android sorts notifications into channels, which its own settings can silence one by one. */
export const PARTNER_CHANNEL = 'partner';
export const REMINDER_CHANNEL = 'reminders';

/**
 * Where the phone stands on showing notifications.
 *   granted  it shows them
 *   ask      it has not been asked yet (or will ask again)
 *   blocked  it was told no, and will not ask again: only the phone's own settings change that
 */
export type Permission = 'granted' | 'ask' | 'blocked';

function permissionFrom(status: Notifications.NotificationPermissionsStatus): Permission {
  if (status.granted) {
    return 'granted';
  }
  return status.canAskAgain ? 'ask' : 'blocked';
}

/**
 * Makes the two channels, and says whether they now exist. Never throws.
 *
 * Expo Go on Android cannot make channels at all: every attempt fails inside Expo Go itself
 * (expo/expo issue 53907). That must not stop anything else. Without them Android puts the
 * app's notifications in a general channel of its own, so they still show.
 */
export async function prepareChannels(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return true;
  }
  try {
    await Notifications.setNotificationChannelAsync(PARTNER_CHANNEL, {
      name: 'From your partner',
      importance: AndroidImportance.HIGH,
      lightColor: '#FF7EB0',
    });
    await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL, {
      name: 'Reminders',
      importance: AndroidImportance.DEFAULT,
      lightColor: '#FF7EB0',
    });
    return true;
  } catch {
    return false;
  }
}

export async function readPermission(): Promise<Permission> {
  return permissionFrom(await Notifications.getPermissionsAsync());
}

/** Shows the phone's own "allow notifications?" question, if the phone still asks. */
export async function askPermission(): Promise<Permission> {
  await prepareChannels();
  return permissionFrom(await Notifications.requestPermissionsAsync());
}

/** Opens Bababoi's page in the phone's own settings, where notifications are allowed or blocked. */
export function openPhoneSettings(): Promise<void> {
  return Linking.openSettings();
}

/** Thrown when this copy of the app was built without what it needs to be reached. */
export class NotSetUpError extends Error {}

/**
 * This phone's address for notifications from your partner. It stays the same for as long as
 * the app stays installed. Needs permission first.
 */
export async function thisPhonesToken(): Promise<string> {
  // Written into the app when it is built for installing (`eas init` puts it in app.json).
  const projectId: unknown = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (typeof projectId !== 'string' || projectId === '') {
    throw new NotSetUpError('This copy of the app was built without an Expo project id.');
  }
  await prepareChannels();
  const token = await Notifications.getExpoPushTokenAsync({ projectId });
  return token.data;
}

/** Tells the database "this phone is mine". Done every time the app opens, signed in. */
export async function registerPhone(token: string): Promise<void> {
  const { error } = await requireSupabase().rpc('register_push_token', { p_token: token, p_platform: Platform.OS });
  if (error) {
    throw error;
  }
}

/** Tells the database to stop sending to this phone. Done just before signing out. */
export async function forgetPhone(token: string): Promise<void> {
  const { error } = await requireSupabase().rpc('unregister_push_token', { p_token: token });
  if (error) {
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Tapping a notification
// ---------------------------------------------------------------------------

/** The pages a notification may open. Anything else in a notification is ignored. */
const PAGES = [/^\/$/, /^\/(journal|lists|projects)$/, /^\/day\/\d{4}-\d{2}-\d{2}$/, /^\/project\/[0-9a-f-]{36}$/i];

/** The tabs among them: these are switched to; the others are opened on top. */
export const isTabPage = (page: string) => PAGES[0].test(page) || PAGES[1].test(page);

/** The page a tapped notification asks for, or null when it names none the app knows. */
export function pageFrom(response: Notifications.NotificationResponse): string | null {
  const url: unknown = response.notification.request.content.data?.url;
  return typeof url === 'string' && PAGES.some((page) => page.test(url)) ? url : null;
}
