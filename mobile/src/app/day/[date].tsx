/** One day's page in the journal: its entries (each with its own photos, note and comments) and the to-dos and projects finished that day. */
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { ChipButton } from '@/components/ui/chip-button';
import { IconButton } from '@/components/ui/icon-button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { PillarTint, Spacing } from '@/constants/theme';
import { EntryCard } from '@/features/journal/entry-card';
import { useJournal } from '@/features/journal/journal-provider';
import { NewEntry } from '@/features/journal/new-entry';
import { useFiled } from '@/features/journal/use-filed';
import { ProjectCard } from '@/features/projects/project-card';
import { OccasionLine } from '@/features/special-days/occasion-line';
import { useSpecialDays } from '@/features/special-days/special-days-provider';
import { TodoItem } from '@/features/todos/todo-item';
import { addDays, formatTitleDay, isDateKey, relativeDayWord, todayKey, type DateKey } from '@/lib/dates';

/** Back to wherever this page was opened from, or to the Journal if it was opened directly. */
function goBack() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/journal');
  }
}

export default function DayScreen() {
  const { date } = useLocalSearchParams<{ date: string }>();

  if (typeof date !== 'string' || !isDateKey(date)) {
    return (
      <Screen>
        <View style={styles.header}>
          <IconButton icon="back" label="Back" variant="soft" size={44} onPress={goBack} />
          <ThemedText type="title">Journal</ThemedText>
        </View>
        <Notice tone="error">That day could not be found. Go back and pick one from the calendar.</Notice>
      </Screen>
    );
  }

  // A fresh page per day, so a half-written entry never carries over when moving between days.
  return <DayPage key={date} date={date} />;
}

function DayPage({ date }: { date: DateKey }) {
  const journal = useJournal();
  const filed = useFiled();
  const { occasionsOn } = useSpecialDays();
  const day = journal.dayOf(date);
  const occasions = occasionsOn(date);
  const todos = filed.todosOn(date);
  const projects = filed.projectsOn(date);
  const isLatest = date >= todayKey();

  const goTo = (other: DateKey) => router.setParams({ date: other });

  return (
    <Screen>
      <View style={styles.header}>
        <IconButton icon="back" label="Back to the journal" variant="soft" size={44} onPress={goBack} />
        <View style={styles.headerText}>
          <ThemedText type="label" themeColor="textSecondary">
            {relativeDayWord(date) ?? 'Journal'}
          </ThemedText>
          <ThemedText type="subtitle" numberOfLines={2}>
            {formatTitleDay(date)}
          </ThemedText>
        </View>
        <IconButton icon="previous" label="The day before" size={40} onPress={() => goTo(addDays(date, -1))} />
        <IconButton icon="next" label="The day after" size={40} onPress={() => goTo(addDays(date, 1))} disabled={isLatest} />
      </View>

      {journal.error && <Notice tone="error">{journal.error}</Notice>}

      {occasions.length > 0 && (
        <Card style={styles.occasions}>
          {occasions.map((occasion) => {
            const own = occasion.row;
            return (
              <OccasionLine
                key={occasion.key}
                occasion={occasion}
                showDate={false}
                onPress={own ? () => router.push({ pathname: '/special-days', params: { edit: own.id } }) : undefined}
              />
            );
          })}
        </Card>
      )}

      {day.entries.map((entry) => (
        <EntryCard key={entry.row.id} entry={entry} />
      ))}

      <NewEntry date={date} first={day.entries.length === 0} />

      {(todos.length > 0 || projects.length > 0) && (
        <View style={styles.section}>
          <ThemedText type="label" themeColor="textSecondary">
            Finished together
          </ThemedText>
          {/* A finished project opens its own page, with all its updates. */}
          {projects.map((project) => (
            <ProjectCard key={project.row.id} project={project} />
          ))}
          {todos.map((todo) => (
            <TodoItem key={todo.id} todo={todo} place="journal" />
          ))}
        </View>
      )}

      {/* A day that is not yet one of your own special days can be made one from here. */}
      {!occasions.some((occasion) => occasion.row) && (
        <ChipButton
          title="Make this a special day"
          icon="star"
          tint={PillarTint.journal}
          variant="outline"
          onPress={() => router.push({ pathname: '/special-days', params: { date } })}
          style={styles.makeSpecial}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  headerText: {
    flex: 1,
    marginLeft: Spacing.one,
  },
  section: {
    gap: Spacing.three,
  },
  occasions: {
    gap: Spacing.two + Spacing.one,
    padding: Spacing.three,
  },
  makeSpecial: {
    alignSelf: 'center',
  },
});
