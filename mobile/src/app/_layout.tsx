import { Fredoka_500Medium } from '@expo-google-fonts/fredoka/500Medium';
import { Fredoka_600SemiBold } from '@expo-google-fonts/fredoka/600SemiBold';
import { Nunito_500Medium } from '@expo-google-fonts/nunito/500Medium';
import { Nunito_700Bold } from '@expo-google-fonts/nunito/700Bold';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { ThemedView } from '@/components/themed-view';
import { ToastProvider } from '@/components/ui/toast';
import { Colors } from '@/constants/theme';
import { JournalProvider } from '@/features/journal/journal-provider';
import { NotificationsProvider } from '@/features/notifications/notifications-provider';
import { ProjectsProvider } from '@/features/projects/projects-provider';
import { SpecialDaysProvider } from '@/features/special-days/special-days-provider';
import { StickersProvider } from '@/features/stickers/stickers-provider';
import { TodosProvider } from '@/features/todos/todos-provider';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { SessionProvider, useSession } from '@/lib/session';

// Keep the splash screen up until the fonts are in and we know whether someone is signed in.
SplashScreen.preventAutoHideAsync();

/**
 * How a page opened over the tabs is shown on Android. A plain page makes Android put the tab
 * screen away while the page is open and build it again on the way back, and until it is built
 * there is only the empty window to show: a white flash before the slide. A see-through page
 * leaves the tab screen in place underneath (the page covers it completely), so going back only
 * has to slide the page off it.
 * Every page opened over the tabs needs this, including one opened from another such page.
 * iPhones keep plain pages: there the screen underneath is never put away, and plain pages keep
 * the swipe back from the edge.
 */
const PAGE = Platform.OS === 'android' ? ({ presentation: 'transparentModal' } as const) : undefined;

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

  // The window behind every screen takes the page colour, so wherever it shows through for a
  // moment (the keyboard closing, a page still being drawn) it is pink and not white.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background]);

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
                    {/* Reminders, the phone's sign-up for your partner's doings, and taps on notifications. */}
                    <NotificationsProvider>
                      {/* Short messages shown over whatever page is open. */}
                      <ToastProvider>
                        <RootNavigator fontsReady={fontsReady} />
                      </ToastProvider>
                    </NotificationsProvider>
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
    // Pages slide in from the right and back out to it, solid all the way.
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      <Stack.Protected guard={inApp} redirectTo={needsSpace ? '/space' : '/sign-in'}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="settings" options={PAGE} />
        <Stack.Screen name="day/[date]" options={PAGE} />
        <Stack.Screen name="project/[id]" options={PAGE} />
        <Stack.Screen name="project/new" options={PAGE} />
        <Stack.Screen name="special-days" options={PAGE} />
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
