/**
 * The couple's shared journal: a photo calendar of the month, and under it the days of that
 * month that have something on their page. Tapping a day opens its page.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { Card } from '@/components/ui/card';
import { ChipButton } from '@/components/ui/chip-button';
import { IconBadge } from '@/components/ui/icon-badge';
import { IconButton } from '@/components/ui/icon-button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { SolidStar } from '@/components/ui/solid-shapes';
import { PillarTint, Radius, Spacing } from '@/constants/theme';
import { entryRemovalAsksOf, firstLine, heartsOf, isFavourite, pageSummary } from '@/features/journal/journal';
import { JournalMonth } from '@/features/journal/journal-month';
import { useJournal } from '@/features/journal/journal-provider';
import { PhotoImage } from '@/features/journal/photo-image';
import { RecycleBin } from '@/features/todos/recycle-bin';
import { useTheme } from '@/hooks/use-theme';
import { removalAsksOf, type TodoRow } from '@/features/todos/todos';
import { useTodos } from '@/features/todos/todos-provider';
import { addMonths, formatDay, formatMonth, relativeDayWord, startOfMonth, todayKey, type DateKey } from '@/lib/dates';

function openDay(date: DateKey) {
  router.push({ pathname: '/day/[date]', params: { date } });
}

export default function JournalScreen() {
  const journal = useJournal();
  const todos = useTodos();
  const today = todayKey();
  const [month, setMonth] = useState(startOfMonth(today));

  // Finished to-dos are filed under the day they were finished.
  const finishedOn = new Map<DateKey, TodoRow[]>();
  for (const todo of todos.finished) {
    if (todo.journal_date) {
      finishedOn.set(todo.journal_date, [...(finishedOn.get(todo.journal_date) ?? []), todo]);
    }
  }

  const daysWithSomething = new Set<DateKey>([...journal.daysWithContent, ...finishedOn.keys()]);
  const monthPrefix = month.slice(0, 7);
  const daysThisMonth = [...daysWithSomething].filter((day) => day.startsWith(monthPrefix)).sort((a, b) => b.localeCompare(a));

  const loading = journal.loading || todos.loading;
  const error = journal.error ?? todos.error;

  return (
    <Screen inTabs>
      <View style={styles.header}>
        <ThemedText type="title" style={styles.title}>
          Journal
        </ThemedText>
        <ChipButton title="Today's page" icon="edit" tint={PillarTint.journal} onPress={() => openDay(today)} />
      </View>

      {error && <Notice tone="error">{error}</Notice>}

      <Card style={styles.calendar}>
        <View style={styles.monthRow}>
          <IconButton icon="previous" label="Previous month" size={40} onPress={() => setMonth(addMonths(month, -1))} />
          <ThemedText type="heading" style={styles.monthName}>
            {formatMonth(month, true)}
          </ThemedText>
          <IconButton
            icon="next"
            label="Next month"
            size={40}
            onPress={() => setMonth(addMonths(month, 1))}
            disabled={month >= startOfMonth(today)}
          />
        </View>
        <JournalMonth month={month} marked={daysWithSomething} onPressDay={openDay} />
      </Card>

      {daysThisMonth.map((day) => (
        <DayRow key={day} date={day} todos={finishedOn.get(day) ?? []} />
      ))}

      {!loading && !error && daysThisMonth.length === 0 && (
        <ThemedText themeColor="textSecondary" style={styles.empty}>
          {month === startOfMonth(today)
            ? 'Nothing on this month’s pages yet. Tap a day to start an entry with photos or a note. To-dos you finish together land on their day too.'
            : `Nothing on the pages of ${formatMonth(month, true)}. Tap a day to add to it.`}
        </ThemedText>
      )}

      {!loading && !error && <RecycleBin place="journal" />}
    </Screen>
  );
}

/** One day that has something on its page, as a card to tap: its picture, first words and counts. */
function DayRow({ date, todos }: { date: DateKey; todos: TodoRow[] }) {
  const { dayOf, meId } = useJournal();
  const theme = useTheme();
  const day = dayOf(date);

  // The first words written that day, from whichever entry has some.
  const note = firstLine(day.entries.find((entry) => entry.row.body.trim() !== '')?.row.body ?? '');
  const summary = pageSummary({
    entries: day.entries.length,
    photos: day.photos.length,
    notes: day.notes,
    comments: day.comments,
    todos: todos.length,
  });
  const favourite = day.entries.some((entry) => isFavourite(entry.row));
  // Things your partner started that wait for your answer: a heart on an entry, or a request
  // to remove an entry or a finished to-do.
  const waiting =
    todos.filter((todo) => removalAsksOf(todo, meId).theirs).length +
    day.entries.filter((entry) => entryRemovalAsksOf(entry.row, meId).theirs).length +
    day.entries.filter((entry) => {
      const hearts = heartsOf(entry.row, meId);
      return hearts.theirs && !hearts.mine;
    }).length;
  const word = relativeDayWord(date);
  const name = formatDay(date);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${word ? `${word}, ` : ''}${name}${favourite ? ', has a favourite' : ''}. ${summary.join(', ')}${waiting > 0 ? '. Something is waiting for your answer' : ''}`}
      onPress={() => openDay(date)}
      style={({ pressed }) => pressed && styles.pressed}>
      <Card style={styles.day}>
        {day.cover ? (
          <PhotoImage photo={day.cover} style={styles.thumb} />
        ) : (
          <IconBadge icon={note !== '' ? 'note' : todos.length > 0 ? 'finished' : 'comment'} tint={PillarTint.journal} size={64} />
        )}
        <View style={styles.dayText}>
          {word && (
            <ThemedText type="label" themeColor="textSecondary">
              {word}
            </ThemedText>
          )}
          <View style={styles.dayName}>
            <ThemedText type="heading">{name}</ThemedText>
            {favourite && <SolidStar size={18} colour={theme.accent} />}
          </View>
          {note !== '' && (
            <ThemedText type="small" numberOfLines={2}>
              {note}
            </ThemedText>
          )}
          {note === '' && todos.length > 0 && (
            <ThemedText type="small" numberOfLines={2}>
              {`Finished: ${todos.map((todo) => todo.title).join(', ')}`}
            </ThemedText>
          )}
          <ThemedText type="small" themeColor="textSecondary">
            {summary.join('  ·  ')}
          </ThemedText>
          {waiting > 0 && (
            <ThemedText type="smallBold" themeColor="accent">
              {waiting === 1 ? '1 thing is waiting for your answer' : `${waiting} things are waiting for your answer`}
            </ThemedText>
          )}
        </View>
        <AppIcon name="next" size={22} color="textSecondary" />
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  title: {
    flex: 1,
  },
  calendar: {
    gap: Spacing.two,
    padding: Spacing.three,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  monthName: {
    flex: 1,
    textAlign: 'center',
  },
  day: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
  },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: Radius.small,
  },
  dayText: {
    flex: 1,
    gap: 2,
  },
  dayName: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + Spacing.half,
  },
  empty: {
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.8,
  },
});
