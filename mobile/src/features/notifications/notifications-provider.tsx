/**
 * Notifications, put to work once for the whole app:
 *   - asks the phone, once, whether it may show notifications;
 *   - hands the database this phone's address every time the app opens signed in, so your
 *     partner's doings can reach it;
 *   - keeps the phone's own reminders (special days, to-dos due) in step with what is in the app;
 *   - opens the right page when a notification is tapped;
 *   - holds your switches for the Settings screen.
 *
 * In a browser there is nothing to notify, so only the switches work there. In preview mode
 * (no backend) the switches work on a copy held in memory.
 */

// First, so the notifications library loads quietly in Expo Go (see that file).
import '@/features/notifications/quiet-expo-go';

import 'expo-sqlite/localStorage/install';

import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { createContext, use, useEffect, useEffectEvent, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';

import {
  askPermission,
  CAN_BE_REACHED,
  EVERYTHING_ON,
  forgetPhone,
  isTabPage,
  loadSettings,
  NotSetUpError,
  ON_A_PHONE,
  openPhoneSettings,
  pageFrom,
  readPermission,
  registerPhone,
  saveSetting,
  thisPhonesToken,
  type NotificationKind,
  type NotificationSettings,
  type Permission,
} from '@/features/notifications/notifications';
import { REMINDER_DAYS_AHEAD, remindersFor, signatureOf, syncReminders } from '@/features/notifications/reminders';
import { useSpecialDays } from '@/features/special-days/special-days-provider';
import { useTodos } from '@/features/todos/todos-provider';
import { addDays, todayKey } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';
import { useSession } from '@/lib/session';

/**
 * Whether notifications from your partner can reach this phone.
 *   browser     this is a web page, not the phone app
 *   checking    not known yet
 *   permission  the phone does not show Bababoi's notifications (see `permission`)
 *   expoGo      this is Expo Go, which can only do reminders
 *   ready       yes
 *   notSetUp    this copy of the app was built without what it needs
 *   failed      the phone or the database said no; it is tried again the next time the app opens
 */
export type Reach = 'browser' | 'checking' | 'permission' | 'expoGo' | 'ready' | 'notSetUp' | 'failed';

export type NotificationsValue = {
  reach: Reach;
  /** Null in a browser, and on a phone until it has answered. */
  permission: Permission | null;
  settings: NotificationSettings;
  /** A plain sentence when your switches could not be loaded (they then show as all on), otherwise null. */
  error: string | null;
  /** Switches one kind on or off. Throws if it could not be saved; the switch then goes back. */
  set: (kind: NotificationKind, on: boolean) => Promise<void>;
  /** Asks the phone to show notifications; if the phone no longer asks, opens its own settings instead. */
  turnOn: () => Promise<void>;
  /** For just before signing out: stops your partner's doings from reaching this phone. Never throws. */
  forgetThisPhone: () => Promise<void>;
};

const NotificationsContext = createContext<NotificationsValue | null>(null);

export function useNotifications(): NotificationsValue {
  const value = use(NotificationsContext);
  if (!value) {
    throw new Error('useNotifications must be used inside <NotificationsProvider>');
  }
  return value;
}

/** Remembered on the phone, so the "allow notifications?" question is put only once. */
const ASKED_KEY = 'bababoi.notifications.asked';

// A notification that arrives while the app is open is shown all the same.
if (ON_A_PHONE) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

type Loaded = { forUser: string; settings: NotificationSettings; error: string | null };
type Registration = { forUser: string; state: 'ready' | 'notSetUp' | 'failed'; token: string | null };

export function NotificationsProvider({ children }: PropsWithChildren) {
  const { status, userId } = useSession();
  const special = useSpecialDays();
  const todos = useTodos();

  const preview = status === 'preview';
  /** Set only once someone is signed in and in a space. */
  const me = status === 'ready' ? userId : null;

  const [permission, setPermission] = useState<Permission | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [sample, setSample] = useState<NotificationSettings>(EVERYTHING_ON);
  const [registration, setRegistration] = useState<Registration | null>(null);

  const mine = me && loaded?.forUser === me ? loaded : null;
  const settings = preview ? sample : (mine?.settings ?? EVERYTHING_ON);

  // What the phone says about showing notifications: asked now, and again whenever the app
  // comes back to the front (the answer can be changed in the phone's own settings meanwhile).
  useEffect(() => {
    if (!ON_A_PHONE) {
      return;
    }
    let live = true;
    const check = () => {
      readPermission()
        .then((answer) => {
          if (live) {
            setPermission(answer);
          }
        })
        .catch(() => {});
    };
    check();
    const listening = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        check();
      }
    });
    return () => {
      live = false;
      listening.remove();
    };
  }, []);

  // The first time someone is signed in on this phone, put the phone's question to them. Once
  // only: after that, turning notifications on is a button in Settings.
  useEffect(() => {
    if (!ON_A_PHONE || !me || permission !== 'ask' || localStorage.getItem(ASKED_KEY) === 'yes') {
      return;
    }
    localStorage.setItem(ASKED_KEY, 'yes');
    askPermission()
      .then(setPermission)
      .catch(() => {});
  }, [me, permission]);

  // Your switches.
  useEffect(() => {
    if (!me) {
      return;
    }
    let live = true;
    loadSettings(me)
      .then((found) => {
        if (live) {
          setLoaded({ forUser: me, settings: found, error: null });
        }
      })
      .catch((error: unknown) => {
        if (live) {
          setLoaded({ forUser: me, settings: EVERYTHING_ON, error: friendlyError(error) });
        }
      });
    return () => {
      live = false;
    };
  }, [me]);

  // "This phone is mine", every time the app opens signed in and allowed to notify.
  const canRegister = CAN_BE_REACHED && me !== null && permission === 'granted';
  useEffect(() => {
    if (!canRegister || !me) {
      return;
    }
    let live = true;
    thisPhonesToken()
      .then(async (token) => {
        await registerPhone(token);
        if (live) {
          setRegistration({ forUser: me, state: 'ready', token });
        }
      })
      .catch((error: unknown) => {
        if (live) {
          setRegistration({ forUser: me, state: error instanceof NotSetUpError ? 'notSetUp' : 'failed', token: null });
        }
      });
    return () => {
      live = false;
    };
  }, [canRegister, me]);

  // The reminders this phone should have waiting.
  //   known    signed in, allowed, and everything they depend on has loaded: set exactly these
  //   none     nobody is signed in, or the phone does not show notifications: clear them
  //   unknown  still loading: leave what is waiting alone
  const today = todayKey();
  const reminders = remindersFor(
    special.occasionsBetween(today, addDays(today, REMINDER_DAYS_AHEAD)),
    todos.open,
    settings,
    today,
  );
  const reminderState =
    status === 'loading' || permission === null || (me !== null && (!mine || special.loading || todos.loading))
      ? 'unknown'
      : me !== null && permission === 'granted'
        ? 'known'
        : 'none';
  const signature = reminderState === 'known' ? signatureOf(reminders) : '';
  const setReminders = useEffectEvent(() => {
    if (reminderState !== 'unknown') {
      void syncReminders(reminderState === 'known' ? reminders : []);
    }
  });
  useEffect(() => {
    if (ON_A_PHONE) {
      setReminders();
    }
  }, [reminderState, signature]);

  let reach: Reach;
  if (!ON_A_PHONE) {
    reach = 'browser';
  } else if (permission === null) {
    reach = 'checking';
  } else if (permission !== 'granted') {
    reach = 'permission';
  } else if (!CAN_BE_REACHED) {
    reach = 'expoGo';
  } else {
    reach = me && registration?.forUser === me ? registration.state : 'checking';
  }

  const value: NotificationsValue = {
    reach,
    permission,
    settings,
    error: mine?.error ?? null,
    set: async (kind, on) => {
      if (!me) {
        setSample((current) => ({ ...current, [kind]: on }));
        return;
      }
      // Shown at once; put back if the database says no. Only this one switch is touched, so
      // two switches flipped quickly do not undo each other.
      const show = (value: boolean) =>
        setLoaded((current) => {
          const base = current?.forUser === me ? current : { forUser: me, settings: EVERYTHING_ON, error: null };
          return { ...base, settings: { ...base.settings, [kind]: value } };
        });
      show(on);
      try {
        const saved = await saveSetting(kind, on);
        show(saved[kind]);
      } catch (error) {
        show(!on);
        throw error;
      }
    },
    turnOn: async () => {
      if (!ON_A_PHONE) {
        return;
      }
      if (permission === 'blocked') {
        await openPhoneSettings();
        return;
      }
      setPermission(await askPermission());
    },
    forgetThisPhone: async () => {
      const token = me && registration?.forUser === me ? registration.token : null;
      if (token) {
        setRegistration(null);
        await forgetPhone(token).catch(() => {});
      }
    },
  };

  return (
    <NotificationsContext value={value}>
      {ON_A_PHONE && <OpenFromNotification ready={status === 'ready'} />}
      {children}
    </NotificationsContext>
  );
}

/**
 * Opens the page a tapped notification names. Waits until someone is signed in, so a tap that
 * starts the app lands on its page once the app is up.
 */
function OpenFromNotification({ ready }: { ready: boolean }) {
  const tapped = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (!ready || !tapped || tapped.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) {
      return;
    }
    const page = pageFrom(tapped);
    // Forgotten at once, so the same tap never opens its page twice.
    Notifications.clearLastNotificationResponseAsync().catch(() => {});
    if (!page) {
      return;
    }
    if (isTabPage(page)) {
      router.navigate(page as Href);
    } else {
      router.push(page as Href);
    }
  }, [ready, tapped]);

  return null;
}
