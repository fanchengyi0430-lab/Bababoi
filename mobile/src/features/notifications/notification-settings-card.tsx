import { useState } from 'react';
import { Platform, StyleSheet, Switch, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { Spacing } from '@/constants/theme';
import { FROM_YOUR_PARTNER, REMINDERS, type KindInfo } from '@/features/notifications/notifications';
import { useNotifications } from '@/features/notifications/notifications-provider';
import { useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { useSession } from '@/lib/session';

/**
 * The Notifications card on the Settings screen: whether this phone shows notifications at all
 * (with a button to turn them on), then one switch for each kind. The switches are your own;
 * your partner has theirs.
 */
export function NotificationSettingsCard() {
  const { status } = useSession();
  const notifications = useNotifications();
  const theme = useTheme();
  const [turningOn, setTurningOn] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const preview = status === 'preview';
  const { reach, permission, settings } = notifications;

  async function turnOn() {
    setProblem(null);
    setTurningOn(true);
    try {
      await notifications.turnOn();
    } catch (error) {
      setProblem(friendlyError(error));
    } finally {
      setTurningOn(false);
    }
  }

  function change(info: KindInfo, on: boolean) {
    setProblem(null);
    notifications.set(info.kind, on).catch((error: unknown) => setProblem(friendlyError(error)));
  }

  const row = (info: KindInfo) => (
    <View key={info.kind} style={styles.row}>
      <View style={styles.rowText}>
        <ThemedText type="smallBold">{info.title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {info.about}
        </ThemedText>
      </View>
      <Switch
        value={settings[info.kind]}
        onValueChange={(on) => change(info, on)}
        trackColor={{ false: theme.border, true: theme.accent }}
        thumbColor="#FFFFFF"
        // A browser colours the knob of a switched-on switch by itself unless told otherwise.
        {...(Platform.OS === 'web' ? { activeThumbColor: '#FFFFFF' } : null)}
        accessibilityLabel={`${info.title} notifications`}
      />
    </View>
  );

  return (
    <Card>
      <ThemedText type="heading">Notifications</ThemedText>

      {preview ? (
        <Notice>You are looking around: the switches work, but nothing is saved and nothing is sent.</Notice>
      ) : reach === 'browser' ? (
        <Notice>Notifications go to the app on your phone, not to this browser page. The switches here are saved for your phone.</Notice>
      ) : reach === 'permission' ? (
        <View style={styles.turnOn}>
          <ThemedText>
            {permission === 'blocked'
              ? 'This phone is set not to show notifications from Bababoi. The button opens the phone’s own settings, where you can allow them.'
              : 'This phone does not show notifications from Bababoi yet.'}
          </ThemedText>
          <Button
            title={permission === 'blocked' ? 'Open phone settings' : 'Turn on notifications'}
            variant="secondary"
            onPress={turnOn}
            loading={turningOn}
          />
        </View>
      ) : reach === 'expoGo' ? (
        <Notice>
          Reminders work here. Notifications from your partner cannot reach Expo Go: they start once Bababoi is installed as its own
          app.
        </Notice>
      ) : reach === 'ready' ? (
        <ThemedText type="small" themeColor="textSecondary">
          This phone is set up: it shows what your partner does, and your reminders.
        </ThemedText>
      ) : reach === 'notSetUp' || reach === 'failed' ? (
        <Notice tone="error">
          {reach === 'notSetUp'
            ? 'This copy of the app was built without what it needs to hear from your partner’s phone. Reminders still work.'
            : 'This phone could not be signed up to hear from your partner’s phone. It tries again the next time the app opens. Reminders still work.'}
        </Notice>
      ) : null}

      {notifications.error && <Notice tone="error">Your switches could not be loaded, so they show as all on. {notifications.error}</Notice>}
      {problem && <Notice tone="error">{problem}</Notice>}

      <View style={styles.group}>
        <ThemedText type="label" themeColor="textSecondary">
          From your partner
        </ThemedText>
        {FROM_YOUR_PARTNER.map(row)}
      </View>

      <View style={styles.group}>
        <ThemedText type="label" themeColor="textSecondary">
          Reminders from this phone
        </ThemedText>
        {REMINDERS.map(row)}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  turnOn: {
    gap: Spacing.three,
  },
  group: {
    gap: Spacing.three,
    marginTop: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
});
