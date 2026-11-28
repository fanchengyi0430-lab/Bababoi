import { useIsFocused } from 'expo-router';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { SolidHeart, SolidStar } from '@/components/ui/solid-shapes';
import { Fonts, PillarTint, Radius, Spacing } from '@/constants/theme';
import { useJournal } from '@/features/journal/journal-provider';
import { StoredPhoto } from '@/features/journal/photo-image';
import { BEATS_PER_PHOTO, FADE_MS, photoAtBeat, useBeat } from '@/features/journal/use-beat';
import { useSpecialDays } from '@/features/special-days/special-days-provider';
import { useAccents } from '@/hooks/use-theme';
import { formatLongDay, startOfMonth, todayKey, weekdayLetters, weeksOfMonth, type DateKey } from '@/lib/dates';

type JournalMonthProps = {
  /** Any day in the month to draw. */
  month: DateKey;
  /** Days that have something on their page other than a photo (words, comments, finished to-dos or projects). */
  marked: ReadonlySet<DateKey>;
  onPressDay: (day: DateKey) => void;
};

/**
 * One month of the journal as a photo calendar. A day with photos shows a picture; with more
 * than one photo it turns through them (the first photo of each entry, then the second of
 * each, and so on; the clock is in `use-beat.ts`). The days start on different beats, so the
 * pictures change a few at a time across the month rather than all at once. A day with only
 * words or finished things shows a dot. A special day of
 * your own carries a small heart, a holiday a small star: under the number, or under the photo
 * (never on it).
 * Tapping a day opens its page. Days still to come cannot be opened.
 */
export function JournalMonth({ month, marked, onPressDay }: JournalMonthProps) {
  const { dayOf, photoLink } = useJournal();
  const { occasionsOn } = useSpecialDays();
  const focused = useIsFocused();
  const stillness = useReducedMotion();
  const today = todayKey();
  const monthPrefix = startOfMonth(month).slice(0, 7);

  const weeks = weeksOfMonth(month).map((week) =>
    week.map((day) => {
      const { slides, photos } = dayOf(day);
      return { day, slides, photoCount: photos.length, occasions: occasionsOn(day) };
    }),
  );

  // The pictures only change while the calendar is on screen, and never for someone who has
  // asked their phone for less motion.
  const anyToTurn = weeks.some((week) => week.some((cell) => cell.slides.length > 1));
  const beat = useBeat(anyToTurn && focused && !stillness);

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

      {weeks.map((week) => (
        <View key={week[0].day} style={styles.week}>
          {week.map(({ day, slides, photoCount, occasions }) => {
            const dayNumber = Number(day.slice(8));
            // Which of the day's photos is up now. Days start on different beats.
            const photo = slides.length > 0 ? slides[photoAtBeat(beat, slides.length, (dayNumber * 5) % BEATS_PER_PHOTO)] : null;

            const hasSomething = photo !== null || marked.has(day);
            // The future has no page yet (unless your partner, a time zone ahead, already made one).
            const openable = day <= today || hasSomething;

            let label = formatLongDay(day);
            for (const occasion of occasions) {
              label += `, ${occasion.name}`;
            }
            if (photoCount > 0) {
              label += photoCount === 1 ? ', 1 photo' : `, ${photoCount} photos`;
            } else if (hasSomething) {
              label += ', has a page';
            }

            return (
              <DayCell
                key={day}
                day={day}
                label={label}
                inMonth={day.startsWith(monthPrefix)}
                isToday={day === today}
                openable={openable}
                hasSomething={hasSomething}
                link={photo ? photoLink(photo) : null}
                path={photo ? photo.storage_path : null}
                mark={occasions.length === 0 ? null : occasions.some((occasion) => occasion.row) ? 'own' : 'holiday'}
                onPress={onPressDay}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}

type DayCellProps = {
  day: DateKey;
  /** What a screen reader says for the day. */
  label: string;
  inMonth: boolean;
  isToday: boolean;
  openable: boolean;
  hasSomething: boolean;
  /** The photo showing now: where it loads from and where it is stored. Both null on a day without photos. */
  link: string | null;
  path: string | null;
  /** A special day of the couple's own, a holiday, or neither. */
  mark: 'own' | 'holiday' | null;
  onPress: (day: DateKey) => void;
};

/**
 * One day of the calendar. It is drawn again only when something about it changes, so the
 * calendar's clock ticking costs nothing for the days whose picture stays put.
 */
const DayCell = memo(function DayCell({ day, label, inMonth, isToday, openable, hasSomething, link, path, mark, onPress }: DayCellProps) {
  const accents = useAccents();
  const { soft, strong } = accents[PillarTint.journal];
  const dayNumber = Number(day.slice(8));
  // A special day of your own carries a heart; a holiday carries a star.
  const shape =
    mark === 'own' ? (
      <SolidHeart size={10} colour={accents.pink.strong} />
    ) : mark === 'holiday' ? (
      <SolidStar size={11} colour={accents.butter.strong} />
    ) : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !openable }}
      disabled={!openable}
      onPress={() => onPress(day)}
      style={({ pressed }) => [styles.cell, !inMonth && styles.otherMonth, pressed && styles.pressed]}>
      <View style={[styles.day, isToday && { borderColor: strong }, isToday && !path && { backgroundColor: soft }]}>
        {path ? (
          <>
            <StoredPhoto link={link} path={path} crossfade={FADE_MS} style={StyleSheet.absoluteFill} />
            <View style={styles.numberOnPhoto}>
              <ThemedText style={styles.numberOnPhotoText}>{dayNumber}</ThemedText>
            </View>
          </>
        ) : (
          <>
            <ThemedText
              type={isToday ? 'smallBold' : 'small'}
              themeColor={openable ? 'text' : 'textSecondary'}
              style={!openable && styles.future}>
              {dayNumber}
            </ThemedText>
            {/* Under the number: the dot for a page with something on it, and the special day's mark. */}
            <View style={styles.under}>
              {(hasSomething || !shape) && <View style={[styles.dot, hasSomething && { backgroundColor: strong }]} />}
              {shape}
            </View>
          </>
        )}
      </View>

      {/* The strip under the day's box: where a photo day's mark goes, so it never covers the photo. */}
      <View style={styles.strip}>{path ? shape : null}</View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  grid: {
    gap: Spacing.half,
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
  },
  // The day's box: a square, with the photo or the number in it.
  day: {
    aspectRatio: 1,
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
  // Always the same height, so a mark under one number does not push it out of line with the others.
  under: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    height: 11,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: Radius.pill,
    backgroundColor: 'transparent',
  },
  // Every day has it, marked or not, so the weeks stay evenly spaced.
  strip: {
    height: 13,
    alignItems: 'center',
    justifyContent: 'center',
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
