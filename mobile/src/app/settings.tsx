/** Settings: rename the shared space, change your own name, see your partner, choose your notifications, sign out. */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { IconButton } from '@/components/ui/icon-button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { NotificationSettingsCard } from '@/features/notifications/notification-settings-card';
import { useNotifications } from '@/features/notifications/notifications-provider';
import { NAME_MAX_LENGTH, renameSpace, renameYourself } from '@/features/settings/names';
import { friendlyError } from '@/lib/errors';
import { useSession } from '@/lib/session';

export default function SettingsScreen() {
  const { status, userId, space, members, refreshSpace, signOut } = useSession();
  const notifications = useNotifications();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const preview = status === 'preview';
  const me = members.find((member) => member.id === userId);
  const partner = members.find((member) => member.id !== userId);

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }

  async function handleSignOut() {
    setSignOutError(null);
    setSigningOut(true);
    try {
      // A signed-out phone should stop hearing what your partner does.
      await notifications.forgetThisPhone();
      await signOut();
    } catch (error) {
      setSignOutError(friendlyError(error));
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <IconButton icon="back" label="Back" variant="soft" size={44} onPress={goBack} />
        <ThemedText type="title">Settings</ThemedText>
      </View>

      {preview && <Notice>You are looking around, so names cannot be changed here. Sign in to change them.</Notice>}

      <Card>
        <ThemedText type="heading">Your shared space</ThemedText>
        <NameEditor
          label="Space name"
          hint="The title at the top of Home, on both your phones."
          saved={space?.name ?? 'Bababoi'}
          disabled={preview || !space}
          onSave={async (name) => {
            if (space) {
              await renameSpace(space.id, name);
              await refreshSpace();
            }
          }}
        />
      </Card>

      <Card>
        <ThemedText type="heading">You</ThemedText>
        <NameEditor
          label="Your name"
          hint="Shown next to the things you add."
          saved={me?.displayName ?? (preview ? 'You' : '')}
          disabled={preview || !userId}
          onSave={async (name) => {
            if (userId) {
              await renameYourself(userId, name);
              await refreshSpace();
            }
          }}
        />
      </Card>

      <Card>
        <ThemedText type="heading">Your partner</ThemedText>
        {partner ? (
          <>
            <ThemedText>{partner.displayName.trim() || 'No name yet'}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              They change their own name on their phone, here in Settings. It updates on yours the next time you open the app.
            </ThemedText>
          </>
        ) : space ? (
          <>
            <ThemedText>Not joined yet. Ask them to install Bababoi, create an account, and enter this code:</ThemedText>
            <ThemedText type="title" selectable style={styles.inviteCode}>
              {space.inviteCode}
            </ThemedText>
          </>
        ) : (
          <ThemedText themeColor="textSecondary">Your partner shows up here once you are both signed in.</ThemedText>
        )}
      </Card>

      <NotificationSettingsCard />

      {signOutError && <Notice tone="error">{signOutError}</Notice>}
      <Button
        title={preview ? 'Leave preview' : 'Sign out'}
        variant="ghost"
        onPress={handleSignOut}
        loading={signingOut}
      />
    </Screen>
  );
}

type NameEditorProps = {
  label: string;
  hint: string;
  /** The name as it is saved right now. */
  saved: string;
  disabled: boolean;
  /** Saves the new name; throws if it could not be saved. */
  onSave: (name: string) => Promise<void>;
};

/** One name in a box with a Save button that wakes up once the name has been changed. */
function NameEditor({ label, hint, saved, disabled, onSave }: NameEditorProps) {
  const [text, setText] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const name = text.trim();
  const changed = name !== saved.trim();

  async function save() {
    if (disabled || saving || !changed) {
      return;
    }
    if (!name) {
      setMessage({ tone: 'error', text: 'Type a name first.' });
      return;
    }

    setMessage(null);
    setSaving(true);
    try {
      await onSave(name);
      setMessage({ tone: 'success', text: 'Saved.' });
    } catch (error) {
      setMessage({ tone: 'error', text: friendlyError(error) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.editor}>
      <TextField
        label={label}
        hint={hint}
        value={text}
        onChangeText={(next) => {
          setText(next);
          setMessage(null);
        }}
        maxLength={NAME_MAX_LENGTH}
        editable={!disabled}
        returnKeyType="done"
        onSubmitEditing={save}
      />
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      <Button title="Save" variant="secondary" onPress={save} loading={saving} disabled={disabled || !changed} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  editor: {
    gap: Spacing.three,
    marginTop: Spacing.two,
  },
  inviteCode: {
    letterSpacing: 4,
  },
});
