/**
 * The couple's shared journal: a photo calendar of the month, and under it two pages to jump
 * back to: yesterday's, and the one with the latest favourite. Tapping a day opens its page.
 */
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { Card } from '@/components/ui/card';
import { ChipButton } from '@/components/ui/chip-button';
import { IconBadge } from '@/components/ui/icon-badge';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { SolidStar } from '@/components/ui/solid-shapes';
import { PillarTint, Radius, Spacing } from '@/constants/theme';
import { entryRemovalAsksOf, firstLine, heartsOf, isFavourite, pageSummary, type JournalPhotoRow } from '@/features/journal/journal';
import { JournalCalendar } from '@/features/journal/journal-calendar';
import { useJournal, type JournalEntry } from '@/features/journal/journal-provider';
import { PhotoImage } from '@/features/journal/photo-image';
import { useFiled } from '@/features/journal/use-filed';
import { projectRemovalAsksOf } from '@/features/projects/projects';
import { type Project } from '@/features/projects/projects-provider';
import { RecycleBin } from '@/features/todos/recycle-bin';
import { removalAsksOf, type TodoRow } from '@/features/todos/todos';
import { useTheme } from '@/hooks/use-theme';
import { addDays, formatDay, todayKey, type DateKey } from '@/lib/dates';

function openDay(date: DateKey) {
  router.push({ pathname: '/day/[date]', params: { date } });
}

export default function JournalScreen() {
  const journal = useJournal();
  // Finished to-dos and projects are filed under the day they were finished.
  const filed = useFiled();
  const today = todayKey();
  const yesterday = addDays(today, -1);

  const daysWithSomething = new Set<DateKey>([...journal.daysWithContent, ...filed.days]);

  // The favourite from the latest day (entries come newest day first); on a day with several, the last one made.
  const favourites = journal.entries.filter((entry) => isFavourite(entry.row));
  const latestFavourite = favourites.filter((entry) => entry.row.entry_date === favourites[0].row.entry_date).at(-1) ?? null;
  const favouriteIsYesterday = latestFavourite?.row.entry_date === yesterday;

  const loading = journal.loading || filed.loading;
  const error = journal.error ?? filed.error;

  return (
    <Screen inTabs>
      <View style={styles.header}>
        <ThemedText type="title" style={styles.title}>
          Journal
        </ThemedText>
        <ChipButton title="Today's page" icon="edit" tint={PillarTint.journal} onPress={() => openDay(today)} />
      </View>

      {error && <Notice tone="error">{error}</Notice>}

      <JournalCalendar marked={daysWithSomething} onPressDay={openDay} />

      {!loading && !error && (
        <>
          <YesterdayCard
            date={yesterday}
            todos={filed.todosOn(yesterday)}
            projects={filed.projectsOn(yesterday)}
            holdsLatestFavourite={favouriteIsYesterday}
          />
          {latestFavourite && !favouriteIsYesterday && <FavouriteCard entry={latestFavourite} />}
          <RecycleBin place="journal" />
        </>
      )}
    </Screen>
  );
}

/** Yesterday's page as a card to tap: its picture, first words and counts, or an invitation to fill it in. */
function YesterdayCard({
  date,
  todos,
  projects,
  holdsLatestFavourite,
}: {
  date: DateKey;
  todos: TodoRow[];
  projects: Project[];
  holdsLatestFavourite: boolean;
}) {
  const { dayOf, meId } = useJournal();
  const day = dayOf(date);
  // What the two of you finished that day, projects first.
  const finished = [...projects.map((project) => project.row.name), ...todos.map((todo) => todo.title)];

  // The first words written that day, from whichever entry has some.
  const note = firstLine(day.entries.find((entry) => entry.row.body.trim() !== '')?.row.body ?? '');
  const summary = pageSummary({
    entries: day.entries.length,
    photos: day.photos.length,
    notes: day.notes,
    comments: day.comments,
    todos: todos.length,
    projects: projects.length,
  });
  const empty = day.entries.length === 0 && finished.length === 0;
  // Things your partner started that wait for your answer: a heart on an entry, or a request
  // to remove an entry, a finished to-do or a finished project.
  const waiting =
    todos.filter((todo) => removalAsksOf(todo, meId).theirs).length +
    projects.filter((project) => projectRemovalAsksOf(project.row, meId).theirs).length +
    day.entries.filter((entry) => entryRemovalAsksOf(entry.row, meId).theirs).length +
    day.entries.filter((entry) => {
      const hearts = heartsOf(entry.row, meId);
      return hearts.theirs && !hearts.mine;
    }).length;

  let words = note;
  if (empty) {
    words = 'Nothing on this page yet. Tap to add photos or a note.';
  } else if (note === '' && finished.length > 0) {
    words = `Finished: ${finished.join(', ')}`;
  }

  return (
    <PageCard
      date={date}
      label={holdsLatestFavourite ? 'Yesterday  ·  Latest favourite' : 'Yesterday'}
      photo={day.cover}
      icon={note !== '' ? 'note' : finished.length > 0 ? 'finished' : empty ? 'addPhoto' : 'comment'}
      starred={day.entries.some((entry) => isFavourite(entry.row))}
      words={words}
      counts={summary}
      waiting={waiting}
    />
  );
}

/** The latest favourite entry as a card to tap: its first photo and first words. Opens its day. */
function FavouriteCard({ entry }: { entry: JournalEntry }) {
  const summary = pageSummary({
    entries: 0,
    photos: entry.photos.length,
    notes: 0,
    comments: entry.comments.length,
    todos: 0,
  });

  return (
    <PageCard
      date={entry.row.entry_date}
      label="Latest favourite"
      photo={entry.photos[0] ?? null}
      icon="heart"
      starred
      words={firstLine(entry.row.body)}
      counts={summary}
      waiting={0}
    />
  );
}

type PageCardProps = {
  date: DateKey;
  /** Why this page is here: "Yesterday", "Latest favourite". */
  label: string;
  photo: JournalPhotoRow | null;
  /** Shown in place of a picture when there is no photo. */
  icon: AppIconName;
  starred: boolean;
  /** A line or two about the page; empty for none. */
  words: string;
  /** "3 photos", "1 comment" and so on. */
  counts: string[];
  /** How many things on the page wait for this person's answer. */
  waiting: number;
};

/** One page of the journal as a card to tap. */
function PageCard({ date, label, photo, icon, starred, words, counts, waiting }: PageCardProps) {
  const theme = useTheme();
  const name = formatDay(date);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${name}. ${[words, ...counts].filter(Boolean).join(', ')}${waiting > 0 ? '. Something is waiting for your answer' : ''}`}
      onPress={() => openDay(date)}
      style={({ pressed }) => pressed && styles.pressed}>
      <Card style={styles.day}>
        {photo ? <PhotoImage photo={photo} style={styles.thumb} /> : <IconBadge icon={icon} tint={PillarTint.journal} size={64} />}
        <View style={styles.dayText}>
          <ThemedText type="label" themeColor="textSecondary">
            {label}
          </ThemedText>
          <View style={styles.dayName}>
            <ThemedText type="heading">{name}</ThemedText>
            {starred && <SolidStar size={18} colour={theme.accent} />}
          </View>
          {words !== '' && (
            <ThemedText type="small" numberOfLines={2}>
              {words}
            </ThemedText>
          )}
          {counts.length > 0 && (
            <ThemedText type="small" themeColor="textSecondary">
              {counts.join('  ·  ')}
            </ThemedText>
          )}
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
  pressed: {
    opacity: 0.8,
  },
});
