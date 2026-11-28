/** Introduces the shared to-do list and partner requests. */
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';

export default function ListsScreen() {
  return (
    <Screen inTabs>
      <ThemedText type="title">Lists</ThemedText>
      <Card>
        <EmptyState
          icon="lists"
          title="Things to do together"
          body="A shared to-do list where either of you can save links and ideas."
        />
      </Card>
      <Card>
        <EmptyState
          icon="request"
          title="Requests"
          body="Ask each other for things, with a due date. The other person can accept or decline."
        />
      </Card>
    </Screen>
  );
}
