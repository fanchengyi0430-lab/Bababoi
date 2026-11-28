import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Fonts, PillarTint, Radius, Spacing } from '@/constants/theme';
import { useJournal } from '@/features/journal/journal-provider';
import { PhotoImage } from '@/features/journal/photo-image';
import { useAccents } from '@/hooks/use-theme';
import { formatLongDay, startOfMonth, todayKey, weekdayLetters, weeksOfMonth, type DateKey } from '@/lib/dates';

type JournalMonthProps = {
  /** Any day in the month to draw. */
  month: DateKey;
  /** Days that have something on their page other than a photo (words, comments, finished to-dos). */
  marked: ReadonlySet<DateKey>;
  onPressDay: (day: DateKey) => void;
};

/**
 * One month of the journal as a photo calendar. A day with photos shows its picture (the first
 * photo of its first favourite entry, or else its first photo); a day with only words or
 * finished to-dos shows a dot.
 * Tapping a day opens its page. Days still to come cannot be opened.
 */
export function JournalMonth({ month, marked, onPressDay }: JournalMonthProps) {
  const { dayOf } = useJournal();
  const { soft, strong } = useAccents()[PillarTint.journal];
  const today = todayKey();
  const monthPrefix = startOfMonth(month).slice(0, 7);

  return (
    <View style={styles.grid}>
      <View style={styles.week}>
        {weekdayLetters().map((letter, index) => (
          <View key={index} style={styles.letter}>
            <ThemedText type="label" themeColor="textSecondary">
              {letter}
            </ThemedText>
          </View>
        ))}
      </View>

      {weeksOfMonth(month).map((week) => (
        <View key={week[0]} style={styles.week}>
          {week.map((day) => {
            const { cover, photos } = dayOf(day);
            const inMonth = day.startsWith(monthPrefix);
            const hasSomething = cover !== null || marked.has(day);
            // The future has no page yet (unless your partner, a time zone ahead, already made one).
            const openable = day <= today || hasSomething;

            let label = formatLongDay(day);
            if (photos.length > 0) {
              label += photos.length === 1 ? ', 1 photo' : `, ${photos.length} photos`;
            } else if (hasSomething) {
              label += ', has a page';
            }

            return (
              <Pressable
                key={day}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ disabled: !openable }}
                disabled={!openable}
                onPress={() => onPressDay(day)}
                style={({ pressed }) => [styles.cell, !inMonth && styles.otherMonth, pressed && styles.pressed]}>
                <View style={[styles.day, day === today && { borderColor: strong }, day === today && !cover && { backgroundColor: soft }]}>
                  {cover ? (
                    <>
                      <PhotoImage photo={cover} style={StyleSheet.absoluteFill} />
                      <View style={styles.numberOnPhoto}>
                        <ThemedText style={styles.numberOnPhotoText}>{Number(day.slice(8))}</ThemedText>
                      </View>
                    </>
                  ) : (
                    <>
                      <ThemedText
                        type={day === today ? 'smallBold' : 'small'}
                        themeColor={openable ? 'text' : 'textSecondary'}
                        style={!openable && styles.future}>
                        {Number(day.slice(8))}
                      </ThemedText>
                      <View style={[styles.dot, hasSomething && { backgroundColor: strong }]} />
                    </>
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    gap: Spacing.one,
  },
  week: {
    flexDirection: 'row',
    gap: Spacing.one,
  },
  letter: {
    flex: 1,
    alignItems: 'center',
    paddingBottom: Spacing.one,
  },
  cell: {
    flex: 1,
    aspectRatio: 1,
  },
  day: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.small,
    // Always there (see-through) so today's ring does not nudge anything.
    borderWidth: 2,
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  // The day's number, readable on any photo.
  numberOnPhoto: {
    position: 'absolute',
    left: 2,
    bottom: 2,
    minWidth: 18,
    paddingHorizontal: 4,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(30, 10, 20, 0.55)',
    alignItems: 'center',
  },
  numberOnPhotoText: {
    fontFamily: Fonts.bodyBold,
    fontSize: 11,
    lineHeight: 15,
    color: '#FFFFFF',
  },
  dot: {
    width: 5,
    height: 5,
    marginTop: 1,
    borderRadius: Radius.pill,
    backgroundColor: 'transparent',
  },
  otherMonth: {
    opacity: 0.4,
  },
  future: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.6,
  },
});
