import { Alert, Platform } from 'react-native';

/**
 * Asks "are you sure?" before something that cannot be undone, then runs `onConfirm` on a yes.
 * Phones get the system dialog; a browser gets its own confirm box (the phone dialog does
 * nothing there).
 */
export function confirmThen(title: string, message: string, confirmLabel: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) {
      onConfirm();
    }
    return;
  }

  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: confirmLabel, style: 'destructive', onPress: onConfirm },
  ]);
}
