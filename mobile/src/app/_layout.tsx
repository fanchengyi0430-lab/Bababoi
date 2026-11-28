import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { ThemedView } from '@/components/themed-view';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { SessionProvider, useSession } from '@/lib/session';

// Keep the splash screen up until we know whether someone is signed in.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const colors = Colors[scheme];
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;

  return (
    <ThemeProvider
      value={{
        ...base,
        colors: {
          ...base.colors,
          background: colors.background,
          card: colors.background,
          text: colors.text,
          border: colors.border,
          primary: colors.accent,
        },
      }}>
      <SessionProvider>
        <RootNavigator />
      </SessionProvider>
      <StatusBar style="auto" />
    </ThemeProvider>
  );
}

/**
 * Decides which group of screens is reachable from the session status (see `lib/session.tsx`):
 * the tabs, the create-or-join-a-space step, or sign-in. A screen in a group whose guard is
 * false redirects to the group that is currently open.
 */
function RootNavigator() {
  const { status } = useSession();
  const loading = status === 'loading';

  useEffect(() => {
    if (!loading) {
      SplashScreen.hide();
    }
  }, [loading]);

  if (loading) {
    return <ThemedView style={{ flex: 1 }} />;
  }

  const inApp = status === 'ready' || status === 'preview';
  const needsSpace = status === 'needsSpace';

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={inApp} redirectTo={needsSpace ? '/space' : '/sign-in'}>
        <Stack.Screen name="(tabs)" />
      </Stack.Protected>
      <Stack.Protected guard={needsSpace} redirectTo="/">
        <Stack.Screen name="(setup)" />
      </Stack.Protected>
      <Stack.Protected guard={!inApp && !needsSpace} redirectTo="/">
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}
