import { Stack } from 'expo-router';

/** The one-time step after sign-up: create a couple space or join your partner's. */
export default function SetupLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
