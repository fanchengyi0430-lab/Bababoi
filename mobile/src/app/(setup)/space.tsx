/** Lets a signed-in person start a shared space or join their partner's space. */
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { friendlyError } from '@/lib/errors';
import { useSession } from '@/lib/session';
import { requireSupabase } from '@/lib/supabase';

export default function SpaceScreen() {
  const { spaceError, refreshSpace, signOut } = useSession();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const errorMessage = [spaceError, actionError].filter(Boolean).join('\n');

  async function createSpace() {
    setActionError(null);
    setCreating(true);
    try {
      const { error } = await requireSupabase().rpc('create_couple', {
        space_name: name.trim() || 'Our space',
      });
      if (error) {
        throw error;
      }
      await refreshSpace();
    } catch (error) {
      setActionError(friendlyError(error));
    } finally {
      setCreating(false);
    }
  }

  async function joinSpace() {
    const inviteCode = code.trim().toUpperCase();
    if (!inviteCode) {
      setActionError('Enter your invite code.');
      return;
    }

    setActionError(null);
    setJoining(true);
    try {
      const { error } = await requireSupabase().rpc('join_couple', { code: inviteCode });
      if (error) {
        throw error;
      }
      await refreshSpace();
    } catch (error) {
      setActionError(friendlyError(error));
    } finally {
      setJoining(false);
    }
  }

  async function handleSignOut() {
    setActionError(null);
    setSigningOut(true);
    try {
      await signOut();
    } catch (error) {
      setActionError(friendlyError(error));
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <Screen>
      <ThemedText type="subtitle">Your space</ThemedText>
      <ThemedText>
        Bababoi is shared by two people. Start a space and invite your partner, or join theirs with a code.
      </ThemedText>
      {errorMessage ? <Notice tone="error">{errorMessage}</Notice> : null}
      <Card>
        <ThemedText type="heading">Start a new space</ThemedText>
        <TextField label="Space name" placeholder="Our space" value={name} onChangeText={setName} />
        <Button title="Start our space" onPress={createSpace} loading={creating} disabled={joining || signingOut} />
      </Card>
      <Card>
        <ThemedText type="heading">Join your partner&apos;s space</ThemedText>
        <TextField
          label="Invite code"
          value={code}
          onChangeText={setCode}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={8}
        />
        <Button
          title="Join with code"
          variant="secondary"
          onPress={joinSpace}
          loading={joining}
          disabled={creating || signingOut}
        />
      </Card>
      <Button title="Sign out" variant="ghost" onPress={handleSignOut} loading={signingOut} disabled={creating || joining} />
    </Screen>
  );
}
