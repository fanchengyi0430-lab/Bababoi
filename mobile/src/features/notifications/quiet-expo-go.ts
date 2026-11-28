/**
 * Expo Go (the app used for testing) cannot receive notifications sent from elsewhere on
 * Android, and the notifications library says so with two warnings every time the app opens.
 * The app already steps around that (see `CAN_BE_REACHED` in `notifications.ts`), so the two
 * warnings are kept off the screen. Nothing else is hidden.
 *
 * This file must be imported before the notifications library, which warns as it loads.
 */
import { isRunningInExpoGo } from 'expo';
import { LogBox } from 'react-native';

if (isRunningInExpoGo()) {
  LogBox.ignoreLogs(['functionality is not fully supported in Expo Go', 'are unavailable in Expo Go on Android']);
}
