import { Fredoka_500Medium } from '@expo-google-fonts/fredoka/500Medium';
import { Fredoka_600SemiBold } from '@expo-google-fonts/fredoka/600SemiBold';
import { Nunito_500Medium } from '@expo-google-fonts/nunito/500Medium';
import { Nunito_700Bold } from '@expo-google-fonts/nunito/700Bold';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { ThemedView } from '@/components/themed-view';
import { Colors } from '@/constants/theme';
import { JournalProvider } from '@/features/journal/journal-provider';
import { ProjectsProvider } from '@/features/projects/projects-provider';
import { SpecialDaysProvider } from '@/features/special-days/special-days-provider';
import { StickersProvider } from '@/features/stickers/stickers-provider';
import { TodosProvider } from '@/features/todos/todos-provider';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { SessionProvider, useSession } from '@/lib/session';

// Keep the splash screen up until the fonts are in and we know whether someone is signed in.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const colors = Colors[scheme];
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;

  // The family names here are the ones `Fonts` in constants/theme refers to.
  const [fontsLoaded, fontError] = useFonts({
    Fredoka_500Medium,
    Fredoka_600SemiBold,
    Nunito_500Medium,
    Nunito_700Bold,
  });
  // If a font fails to load, carry on with the system font rather than hang on the splash screen.
  const fontsReady = fontsLoaded || fontError !== null;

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
      {/* Swipes (turning the calendar's month) are only noticed inside this root. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SessionProvider>
          <TodosProvider>
            <JournalProvider>
              <ProjectsProvider>
                <SpecialDaysProvider>
                  {/* Reads the journal once for the stickers that fall behind every screen. */}
                  <StickersProvider>
                    <RootNavigator fontsReady={fontsReady} />
                  </StickersProvider>
                </SpecialDaysProvider>
              </ProjectsProvider>
            </JournalProvider>
          </TodosProvider>
        </SessionProvider>
      </GestureHandlerRootView>
      <StatusBar style="auto" />
    </ThemeProvider>
  );
}

/**
 * Decides which group of screens is reachable from the session status (see `lib/session.tsx`):
 * the tabs, the create-or-join-a-space step, or sign-in. A screen in a group whose guard is
 * false redirects to the group that is currently open.
 */
function RootNavigator({ fontsReady }: { fontsReady: boolean }) {
  const { status } = useSession();
  const loading = status === 'loading' || !fontsReady;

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
    // Pages slide over one another, solid all the way. (Android's own way of going back fades
    // both pages at once, and the empty window behind them flashes through.)
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      <Stack.Protected guard={inApp} redirectTo={needsSpace ? '/space' : '/sign-in'}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="day/[date]" />
        <Stack.Screen name="project/[id]" />
        <Stack.Screen name="project/new" />
        <Stack.Screen name="special-days" />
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
