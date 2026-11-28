/**
 * The couple's special days (birthdays, anniversaries, anything else that comes round every
 * year): add one, change one, remove one. Under them, the US holidays the calendar already knows.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { IconBadge } from '@/components/ui/icon-badge';
import { IconButton } from '@/components/ui/icon-button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { OCCASION_ICONS, OccasionLine, occasionTint } from '@/features/special-days/occasion-line';
import { SpecialDayForm } from '@/features/special-days/special-day-form';
import { awayLabel, detailIn, nextOccurrence, repeatLabel, usHolidaysOf, type SpecialDayRow } from '@/features/special-days/special-days';
import { useSpecialDays } from '@/features/special-days/special-days-provider';
import { formatDay, isDateKey, todayKey } from '@/lib/dates';

/** Back to wherever this screen was opened from, or to the Journal if it was opened directly. */
function goBack() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/journal');
  }
}

export default function SpecialDaysScreen() {
  // `add` opens the form for a new day, `date` opens it on that day, `edit` opens one of the couple's days.
  const params = useLocalSearchParams<{ add?: string; date?: string; edit?: string }>();
  const { days, loading, error, add, edit, remove } = useSpecialDays();
  const today = todayKey();
  const thisYear = Number(today.slice(0, 4));

  const startDate = typeof params.date === 'string' && isDateKey(params.date) ? params.date : null;
  // Which form is open: 'new', the id of the day being changed, or none.
  const [open, setOpen] = useState<string | null>(
    typeof params.edit === 'string' ? params.edit : params.add || startDate ? 'new' : null,
  );

  // The couple's days, the next one to come round first.
  const coming = days
    .map((day) => ({ day, next: nextOccurrence(day, today) }))
    .sort((a, b) => a.next.localeCompare(b.next) || a.day.name.localeCompare(b.day.name));

  // Each holiday's next date, soonest first.
  const holidays = [...usHolidaysOf(thisYear), ...usHolidaysOf(thisYear + 1)]
    .filter((holiday) => holiday.date >= today)
    .slice(0, usHolidaysOf(thisYear).length);

  return (
    <Screen>
      <View style={styles.header}>
        <IconButton icon="back" label="Back" variant="soft" size={44} onPress={goBack} />
        <ThemedText type="subtitle" style={styles.headerText}>
          Special days
        </ThemedText>
      </View>

      <ThemedText themeColor="textSecondary">
        Birthdays, anniversaries and other days of your own. Each one comes round every year, with a little heart on the calendar
        for both of you.
      </ThemedText>

      {error && <Notice tone="error">{error}</Notice>}

      {open === 'new' ? (
        <Card style={styles.formCard}>
          <ThemedText type="heading">A new special day</ThemedText>
          <SpecialDayForm
            startMonth={startDate ? Number(startDate.slice(5, 7)) : undefined}
            startDay={startDate ? Number(startDate.slice(8)) : null}
            saveLabel="Add it to the calendar"
            onSave={async (draft) => {
              await add(draft);
              setOpen(null);
            }}
            onCancel={() => setOpen(null)}
          />
        </Card>
      ) : (
        <Button title="Add a special day" onPress={() => setOpen('new')} />
      )}

      <View style={styles.section}>
        <ThemedText type="label" themeColor="textSecondary">
          Yours
        </ThemedText>

        {coming.map(({ day, next }) =>
          open === day.id ? (
            <Card key={day.id} style={styles.formCard}>
              <ThemedText type="heading">Change this special day</ThemedText>
              <SpecialDayForm
                day={day}
                saveLabel="Save"
                onSave={async (draft) => {
                  await edit(day, draft);
                  setOpen(null);
                }}
                onRemove={async () => {
                  await remove(day);
                  setOpen(null);
                }}
                onCancel={() => setOpen(null)}
              />
            </Card>
          ) : (
            <SpecialDayCard key={day.id} day={day} next={next} today={today} onPress={() => setOpen(day.id)} />
          ),
        )}

        {!loading && coming.length === 0 && (
          <ThemedText type="small" themeColor="textSecondary">
            None yet. Add a birthday or the day you met, and it shows on the calendar every year.
          </ThemedText>
        )}
      </View>

      <View style={styles.section}>
        <ThemedText type="label" themeColor="textSecondary">
          US holidays, already on the calendar
        </ThemedText>
        <Card style={styles.holidays}>
          {holidays.map((holiday) => (
            <OccasionLine key={`${holiday.date}-${holiday.key}`} occasion={holiday} />
          ))}
        </Card>
      </View>
    </Screen>
  );
}

type SpecialDayCardProps = {
  day: SpecialDayRow;
  /** The next day it comes round. */
  next: string;
  today: string;
  onPress: () => void;
};

/** One of the couple's special days as a card to tap: when it comes round, and when next. */
function SpecialDayCard({ day, next, today, onPress }: SpecialDayCardProps) {
  const detail = detailIn(day, Number(next.slice(0, 4)));
  const nextWords = `Next: ${formatDay(next)}, ${awayLabel(next, today)}${detail ? `  ·  ${detail}` : ''}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${day.name}. ${repeatLabel(day)}. ${nextWords}. Change this special day`}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}>
      <Card style={styles.day}>
        <IconBadge icon={OCCASION_ICONS[day.kind]} tint={occasionTint(day.kind)} size={48} />
        <View style={styles.dayText}>
          <ThemedText type="heading">{day.name}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {repeatLabel(day)}
          </ThemedText>
          <ThemedText type="small">{nextWords}</ThemedText>
        </View>
        <AppIcon name="edit" size={20} color="textSecondary" />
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
  headerText: {
    flex: 1,
    marginLeft: Spacing.one,
  },
  section: {
    gap: Spacing.three,
  },
  formCard: {
    gap: Spacing.three,
  },
  day: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
  },
  dayText: {
    flex: 1,
    gap: 2,
  },
  holidays: {
    gap: Spacing.two + Spacing.one,
    padding: Spacing.three,
  },
  pressed: {
    opacity: 0.8,
  },
});
