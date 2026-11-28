import { Stack } from 'expo-router';

/** Screens for someone who is not signed in: sign-in and sign-up. */
export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
