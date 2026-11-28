/** Shows the couple's space, partner invitation, and activity summaries. */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { useSession } from '@/lib/session';

const summaries = [
  { icon: 'request', title: 'Requests', body: 'No open requests.' },
  { icon: 'lists', title: 'To-dos', body: 'Nothing on the list yet.' },
  { icon: 'journal', title: 'Memories', body: 'No entries yet. Today is a good day to start.' },
  { icon: 'projects', title: 'Projects', body: 'No projects yet.' },
] as const;

export default function HomeScreen() {
  const { status, userId, space, members, signOut } = useSession();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const partner = members.find((member) => member.id !== userId)?.displayName?.trim() || 'your partner';
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  async function handleSignOut() {
    setSignOutError(null);
    setSigningOut(true);
    try {
      await signOut();
    } catch (error) {
      setSignOutError(friendlyError(error));
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <Screen inTabs>
      <View style={styles.textGroup}>
        <ThemedText type="label" themeColor="textSecondary">{today}</ThemedText>
        <ThemedText type="title">{space?.name ?? 'Bababoi'}</ThemedText>
      </View>
      {status === 'preview' && (
        <Notice>You are looking around. Nothing is saved until the app is connected and you sign in.</Notice>
      )}
      {status === 'ready' && space && members.length < 2 && (
        <Card>
          <ThemedText type="heading">Invite your partner</ThemedText>
          <ThemedText>Ask them to install Bababoi, create an account, and enter this code:</ThemedText>
          <ThemedText type="title" selectable style={styles.inviteCode}>{space.inviteCode}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            The code stops working once they have joined.
          </ThemedText>
        </Card>
      )}
      {members.length === 2 && (
        <ThemedText type="small" themeColor="textSecondary">You and {partner}</ThemedText>
      )}
      {summaries.map(({ icon, title, body }) => (
        <Card key={icon} style={styles.summary}>
          <AppIcon name={icon} color="accent" />
          <View style={[styles.textGroup, styles.summaryText]}>
            <ThemedText type="heading">{title}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{body}</ThemedText>
          </View>
        </Card>
      ))}
      {signOutError && <Notice tone="error">{signOutError}</Notice>}
      <Button
        title={status === 'preview' ? 'Leave preview' : 'Sign out'}
        variant="ghost"
        onPress={handleSignOut}
        loading={signingOut}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  textGroup: {
    gap: Spacing.one,
  },
  inviteCode: {
    letterSpacing: 4,
  },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  summaryText: {
    flex: 1,
  },
});
