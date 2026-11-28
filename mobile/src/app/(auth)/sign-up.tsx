/** Create an account and show the email confirmation step when required. */
import { router } from 'expo-router';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { friendlyError } from '@/lib/errors';
import { requireSupabase } from '@/lib/supabase';

export default function SignUpScreen() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);

  const nameError = name.trim() ? null : 'Enter your name.';
  const emailError = email.trim() ? null : 'Enter your email.';
  const passwordError = password.length >= 8 ? null : 'Use at least 8 characters.';

  async function createAccount() {
    setSubmitted(true);
    setErrorMessage(null);
    setNeedsConfirmation(false);
    if (nameError || emailError || passwordError) {
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await requireSupabase().auth.signUp({
        email: email.trim(),
        password,
        options: { data: { display_name: name.trim() } },
      });
      if (error) {
        throw error;
      }
      setNeedsConfirmation(data.session === null);
    } catch (error) {
      setErrorMessage(friendlyError(error));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen centered>
      <ThemedText type="subtitle">Create your account</ThemedText>
      <ThemedText themeColor="textSecondary">Each of you makes one. Then you join the same space.</ThemedText>
      <TextField
        label="Your name"
        value={name}
        onChangeText={setName}
        autoCapitalize="words"
        error={submitted ? nameError : null}
      />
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
        autoComplete="new-password"
        hint="At least 8 characters"
        error={submitted ? passwordError : null}
      />
      {errorMessage && <Notice tone="error">{errorMessage}</Notice>}
      {needsConfirmation && (
        <Notice tone="success">Almost there. Open the confirmation link we emailed you, then sign in.</Notice>
      )}
      <Button title="Create account" onPress={createAccount} loading={loading} />
      <Button
        title="I already have an account"
        variant="ghost"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/sign-in'))}
      />
    </Screen>
  );
}
