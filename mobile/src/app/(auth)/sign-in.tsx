/** Sign in to Bababoi or explore a preview when the backend is unconfigured. */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { friendlyError } from '@/lib/errors';
import { useSession } from '@/lib/session';
import { requireSupabase } from '@/lib/supabase';

const styles = StyleSheet.create({
  brand: {
    alignItems: 'center',
    gap: Spacing.two,
  },
  // The puffy heart sticker above the app name.
  heart: {
    width: 88,
    height: 88,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.two,
  },
  tagline: {
    textAlign: 'center',
  },
});

export default function SignInScreen() {
  const theme = useTheme();
  const { status, enterPreview } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const emailError = email.trim() ? null : 'Enter your email.';
  const passwordError = password ? null : 'Enter your password.';

  async function signIn() {
    setSubmitted(true);
    setErrorMessage(null);
    if (emailError || passwordError) {
      return;
    }

    setLoading(true);
    try {
      const { error } = await requireSupabase().auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        throw error;
      }
    } catch (error) {
      setErrorMessage(friendlyError(error));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen centered>
      <View style={styles.brand}>
        <View style={[styles.heart, { backgroundColor: theme.backgroundElement, boxShadow: `0 8px 24px ${theme.shadow}` }]}>
          <AppIcon name="heart" size={40} color="accent" />
        </View>
        <ThemedText type="title">Bababoi</ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.tagline}>
          A shared space for the two of you.
        </ThemedText>
      </View>
      {status === 'unconfigured' ? (
        <>
          <Notice>This copy of the app is not connected to its backend yet, so signing in is not possible.</Notice>
          <Button title="Look around" onPress={enterPreview} />
        </>
      ) : (
        <>
          <TextField
            label="Email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            error={submitted ? emailError : null}
          />
          <TextField
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="current-password"
            error={submitted ? passwordError : null}
          />
          {errorMessage && <Notice tone="error">{errorMessage}</Notice>}
          <Button title="Sign in" onPress={signIn} loading={loading} />
          <Button title="Create an account" variant="ghost" onPress={() => router.push('/sign-up')} />
        </>
      )}
    </Screen>
  );
}
