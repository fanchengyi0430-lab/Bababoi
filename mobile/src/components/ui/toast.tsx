import { createContext, use, useEffect, useState, type PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Toast = { text: string; icon?: AppIconName };

type ToastValue = {
  /** Shows a short message near the bottom of the screen for a few seconds, over whatever page is open. */
  say: (text: string, icon?: AppIconName) => void;
};

const ToastContext = createContext<ToastValue | null>(null);

export function useToast(): ToastValue {
  const value = use(ToastContext);
  if (!value) {
    throw new Error('useToast must be used inside <ToastProvider>');
  }
  return value;
}

/** How long a message stays up: long enough to read it, and never less than a few seconds. */
const shownFor = (text: string) => Math.max(3500, text.length * 60);

/**
 * Holds the one message that is showing, for the whole app. It sits above every page and above
 * the tab bar, takes no taps, and goes away by itself; a newer message replaces it at once.
 */
export function ToastProvider({ children }: PropsWithChildren) {
  const [toast, setToast] = useState<Toast | null>(null);
  const insets = useSafeAreaInsets();
  const theme = useTheme();

  useEffect(() => {
    if (!toast) {
      return;
    }
    // Only clears the message this timer was set for, never a newer one.
    const timer = setTimeout(() => setToast((current) => (current === toast ? null : current)), shownFor(toast.text));
    return () => clearTimeout(timer);
  }, [toast]);

  const say = (text: string, icon?: AppIconName) => setToast({ text, icon });

  return (
    <ToastContext value={{ say }}>
      {children}
      {toast && (
        <View style={[styles.host, { bottom: insets.bottom + TAB_BAR_ROOM }]}>
          {/* The colours are the page's, swapped: dark on a light page, light on a dark one. */}
          <View
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[styles.toast, { backgroundColor: theme.text, boxShadow: `0 6px 18px ${theme.shadow}` }]}>
            {toast.icon && <AppIcon name={toast.icon} size={18} tint={theme.background} />}
            <ThemedText type="smallBold" style={[styles.text, { color: theme.background }]}>
              {toast.text}
            </ThemedText>
          </View>
        </View>
      )}
    </ToastContext>
  );
}

/** Room left under the message, so it clears the tab bar on the pages that have one. */
const TAB_BAR_ROOM = 96;

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
    pointerEvents: 'none',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    maxWidth: 440,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.half,
    borderRadius: Radius.large,
  },
  text: {
    flexShrink: 1,
  },
});
