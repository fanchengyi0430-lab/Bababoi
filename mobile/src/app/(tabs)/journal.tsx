/** Introduces the couple's shared journal while it has no entries. */
import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';

export default function JournalScreen() {
  return (
    <Screen inTabs>
      <ThemedText type="title">Journal</ThemedText>
      <EmptyState
        icon="journal"
        title="One page for every day"
        body="Photos, captions and notes you both add to, laid out on a calendar. Coming in the next milestone."
      />
    </Screen>
  );
}
