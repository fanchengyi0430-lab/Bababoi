/**
 * Turns a thrown value or a backend error into one plain sentence a person can act on.
 * Known backend messages are reworded; anything else is shown as-is so problems stay diagnosable.
 */
export function friendlyError(error: unknown): string {
  const message = extractMessage(error);
  const lower = message.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return 'That email and password do not match an account.';
  }
  if (lower.includes('user already registered')) {
    return 'There is already an account with that email. Try signing in instead.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Confirm your email first: open the link we sent you, then sign in.';
  }
  if (lower.includes('password should be at least')) {
    return 'That password is too short. Use at least 8 characters.';
  }
  if (lower.includes('unable to validate email address') || lower.includes('invalid email')) {
    return 'That does not look like an email address.';
  }
  if (lower.includes('network request failed') || lower.includes('failed to fetch')) {
    return 'Could not reach the server. Check your connection and try again.';
  }
  // The app expects a table, column or function the database does not have (yet).
  if (lower.includes('schema cache') || lower.includes('could not find the') || lower.includes('does not exist')) {
    return 'The database is missing its latest update. Apply the newest SQL file in supabase/migrations.';
  }
  if (lower.includes('permission denied')) {
    return 'The database refused that request. Re-apply the SQL in supabase/migrations to restore its access rules.';
  }

  return message || 'Something went wrong. Please try again.';
}

function extractMessage(error: unknown): string {
  if (typeof error === 'string') {
    return error;
  }
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    return error.message;
  }
  return '';
}
