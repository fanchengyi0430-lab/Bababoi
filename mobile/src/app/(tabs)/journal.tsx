/** The couple's shared journal. So far it holds the to-dos you finished together, day by day. */
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { PillarTint } from '@/constants/theme';
import { FinishedTodos } from '@/features/todos/finished-todos';
import { RecycleBin } from '@/features/todos/recycle-bin';
import { useTodos } from '@/features/todos/todos-provider';

export default function JournalScreen() {
  const { finished, loading, error } = useTodos();

  return (
    <Screen inTabs>
      <ThemedText type="title">Journal</ThemedText>

      {error && <Notice tone="error">{error}</Notice>}

      <FinishedTodos />

      {!loading && !error && finished.length === 0 && (
        <ThemedText themeColor="textSecondary">
          Nothing here yet. When you have both ticked a to-do, it lands here under that day.
        </ThemedText>
      )}

      <Card>
        <EmptyState
          icon="journal"
          tint={PillarTint.journal}
          title="One page for every day"
          body="Photos, captions and notes you both add to, laid out on a calendar. Coming next."
        />
      </Card>

      {!loading && !error && <RecycleBin place="journal" />}
    </Screen>
  );
}
