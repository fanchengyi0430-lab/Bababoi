import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { Card } from '@/components/ui/card';
import { ChipButton } from '@/components/ui/chip-button';
import { IconButton } from '@/components/ui/icon-button';
import { MonthYearPicker } from '@/components/ui/month-year-picker';
import { PillarTint, Spacing } from '@/constants/theme';
import { JournalMonth } from '@/features/journal/journal-month';
import { OccasionLine } from '@/features/special-days/occasion-line';
import { useSpecialDays } from '@/features/special-days/special-days-provider';
import { addMonths, endOfMonth, formatMonth, startOfMonth, todayKey, type DateKey } from '@/lib/dates';

type JournalCalendarProps = {
  /** Days that have something on their page other than a photo (words, comments, finished to-dos or projects). */
  marked: ReadonlySet<DateKey>;
  onPressDay: (day: DateKey) => void;
};

/** The month sliding out of the way, and the next one sliding in. */
const SLIDE_OUT = { duration: 140 };
const SLIDE_IN = { duration: 200 };
/** A tap that lands this soon after a swipe was the swipe's own ending, not a tap. */
const TAP_AFTER_SWIPE_MS = 350;

/**
 * The journal's calendar: one month of photos at a time. Swipe sideways for the month before
 * or after; tap the month's name to jump to any month of any year. Under the days it lists the
 * month's special days and holidays.
 */
export function JournalCalendar({ marked, onPressDay }: JournalCalendarProps) {
  const { occasionsBetween } = useSpecialDays();
  const [month, setMonth] = useState(startOfMonth(todayKey()));
  const [picking, setPicking] = useState(false);
  // How wide the calendar is, to know how far a month slides.
  const [width, setWidth] = useState(0);

  // How far the month on screen is pushed sideways.
  const shift = useSharedValue(0);
  // The side the next month comes in from: 1 from the right, -1 from the left, 0 without sliding.
  const comingFrom = useRef(0);
  const swipedAt = useRef(0);

  const occasions = occasionsBetween(startOfMonth(month), endOfMonth(month));

  // A new month is on screen: slide it in from the side the old one left towards.
  useEffect(() => {
    if (comingFrom.current !== 0 && width > 0) {
      shift.set(comingFrom.current * width);
      shift.set(withTiming(0, SLIDE_IN));
    } else {
      shift.set(0);
    }
    comingFrom.current = 0;
  }, [month, shift, width]);

  /** The old month has slid away: put up the next one. */
  function turn(months: number) {
    comingFrom.current = months;
    setMonth((current) => addMonths(current, months));
  }

  /** Slides the month away to the left (forward a month) or the right (back a month). */
  function slide(months: number) {
    'worklet';
    shift.set(
      withTiming(-months * Math.max(width, 1), SLIDE_OUT, (finished) => {
        'worklet';
        if (finished) {
          scheduleOnRN(turn, months);
        }
      }),
    );
  }

  function noteSwipe() {
    swipedAt.current = Date.now();
  }

  // A sideways drag turns the month; an up-and-down one is left to the page's scrolling.
  const swipe = usePanGesture({
    maxPointers: 1,
    activeOffsetX: [-14, 14],
    failOffsetY: [-12, 12],
    onActivate: () => {
      'worklet';
      scheduleOnRN(noteSwipe);
    },
    onUpdate: (event) => {
      'worklet';
      shift.set(event.translationX);
    },
    onDeactivate: (event) => {
      'worklet';
      scheduleOnRN(noteSwipe);
      const far = Math.max(width, 1) * 0.22;
      if (!event.canceled && (event.translationX < -far || (event.translationX < -12 && event.velocityX < -500))) {
        slide(1);
      } else if (!event.canceled && (event.translationX > far || (event.translationX > 12 && event.velocityX > 500))) {
        slide(-1);
      } else {
        shift.set(withTiming(0, SLIDE_IN));
      }
    },
  });

  const slideStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shift.get() }],
    opacity: 1 - Math.min(1, Math.abs(shift.get()) / Math.max(width, 1)) * 0.7,
  }));

  function pressDay(day: DateKey) {
    if (Date.now() - swipedAt.current > TAP_AFTER_SWIPE_MS) {
      onPressDay(day);
    }
  }

  const monthName = formatMonth(month, true);

  return (
    <Card style={styles.card}>
      <View style={styles.monthRow}>
        {/* A browser has no swipe to speak of, so it keeps arrows. */}
        {Platform.OS === 'web' && !picking && <IconButton icon="previous" label="Previous month" size={40} onPress={() => slide(-1)} />}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={picking ? `${monthName}. Close the month chooser` : `${monthName}. Choose another month or year`}
          accessibilityState={{ expanded: picking }}
          onPress={() => setPicking(!picking)}
          hitSlop={6}
          style={({ pressed }) => [styles.monthName, pressed && styles.pressed]}>
          <ThemedText type="heading">{monthName}</ThemedText>
          <AppIcon name={picking ? 'collapse' : 'expand'} size={22} color="textSecondary" />
        </Pressable>
        {Platform.OS === 'web' && !picking && <IconButton icon="next" label="Next month" size={40} onPress={() => slide(1)} />}
      </View>

      {picking ? (
        <MonthYearPicker
          month={month}
          tint={PillarTint.journal}
          onChoose={(chosen) => {
            setMonth(chosen);
            setPicking(false);
          }}
        />
      ) : (
        <>
          <View style={styles.window} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
            <GestureDetector gesture={swipe}>
              <Animated.View style={slideStyle}>
                <JournalMonth month={month} marked={marked} onPressDay={pressDay} />
              </Animated.View>
            </GestureDetector>
          </View>

          {occasions.length > 0 && (
            <View style={styles.occasions}>
              {occasions.map((occasion) => {
                const own = occasion.row;
                return (
                  <OccasionLine
                    key={`${occasion.date}-${occasion.key}`}
                    occasion={occasion}
                    onPress={own ? () => router.push({ pathname: '/special-days', params: { edit: own.id } }) : undefined}
                  />
                );
              })}
            </View>
          )}

          <ChipButton
            title="Add a special day"
            icon="add"
            tint={PillarTint.journal}
            variant="outline"
            onPress={() => router.push({ pathname: '/special-days', params: { add: '1' } })}
            style={styles.add}
          />
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
    padding: Spacing.three,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
  },
  monthName: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
  },
  // The month slides inside this frame; what is pushed past its edges is cut off.
  window: {
    overflow: 'hidden',
  },
  occasions: {
    gap: Spacing.two,
    paddingHorizontal: Spacing.one,
  },
  add: {
    alignSelf: 'flex-start',
  },
  pressed: {
    opacity: 0.6,
  },
});
