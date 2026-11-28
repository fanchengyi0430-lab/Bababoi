/**
 * The single connection to the backend (Supabase).
 *
 * The URL and publishable key come from `.env.local` (see `.env.example`). Both are safe to ship
 * inside the app: what a signed-in person may read or change is enforced by the database's
 * row-level security rules, not by keeping this key secret.
 */

import 'expo-sqlite/localStorage/install';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

// Demo mode (`npm run web:demo`) starts the app with no backend at all, for looking at screens
// without an account. It cannot reach any data: no client is created.
const demoMode = process.env.EXPO_PUBLIC_DEMO_MODE === '1';

const url = demoMode ? undefined : process.env.EXPO_PUBLIC_SUPABASE_URL;
const publishableKey = demoMode ? undefined : process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** False in demo mode or until `.env.local` has been filled in. The app then offers a look-around preview instead of sign-in. */
export const isSupabaseConfigured = Boolean(url && publishableKey);

/** `null` when the backend is not configured; use `requireSupabase()` anywhere that needs a live client. */
export const supabase: SupabaseClient | null =
  url && publishableKey
    ? createClient(url, publishableKey, {
        auth: {
          storage: localStorage,
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: false,
        },
      })
    : null;

/** The backend client, for code that only runs once the app is configured and someone is signing in or signed in. */
export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error('The app is not connected to a backend yet. Fill in .env.local and restart.');
  }
  return supabase;
}

// On phones, only keep refreshing the sign-in token while the app is in the foreground.
if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}
