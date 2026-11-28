import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, type AccentName } from '@/constants/theme';
import { useAccents } from '@/hooks/use-theme';
import { formatLongDay, startOfMonth, todayKey, weekdayLetters, weeksOfMonth, type DateKey } from '@/lib/dates';

type MonthGridProps = {
  /** Any day in the month to draw. */
  month: DateKey;
  /** Days from `chosenStart` to `chosenEnd` (both included) are drawn as chosen. */
  chosenStart?: DateKey | null;
  chosenEnd?: DateKey | null;
  tint?: AccentName;
  onPressDay: (day: DateKey) => void;
};

/** One month as a grid of days you can tap: a row of weekday letters, then whole weeks. */
export function MonthGrid({ month, chosenStart, chosenEnd, tint = 'pink', onPressDay }: MonthGridProps) {
  const { soft, strong } = useAccents()[tint];
  const today = todayKey();
  const monthPrefix = startOfMonth(month).slice(0, 7);

  return (
    <View style={styles.grid}>
      <View style={styles.week}>
        {weekdayLetters().map((letter, index) => (
          <View key={index} style={styles.cell}>
            <ThemedText type="label" themeColor="textSecondary">
              {letter}
            </ThemedText>
          </View>
        ))}
      </View>

      {weeksOfMonth(month).map((week) => (
        <View key={week[0]} style={styles.week}>
          {week.map((day) => {
            const inMonth = day.startsWith(monthPrefix);
            const chosen = Boolean(chosenStart && chosenEnd && day >= chosenStart && day <= chosenEnd);

            return (
              <Pressable
                key={day}
                accessibilityRole="button"
                accessibilityLabel={formatLongDay(day)}
                accessibilityState={{ selected: chosen }}
                onPress={() => onPressDay(day)}
                style={({ pressed }) => [styles.cell, pressed && styles.pressed]}>
                <View
                  style={[
                    styles.day,
                    chosen && { backgroundColor: soft },
                    day === today && { borderColor: strong },
                  ]}>
                  <ThemedText
                    type={chosen || day === today ? 'smallBold' : 'small'}
                    themeColor={inMonth ? 'text' : 'textSecondary'}
                    style={[!inMonth && styles.otherMonth, chosen && { color: strong }]}>
                    {Number(day.slice(8))}
                  </ThemedText>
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
  },
  cell: {
    flex: 1,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  day: {
    width: 36,
    height: 36,
    borderRadius: Radius.pill,
    // Always there (see-through) so today's ring does not nudge the number.
    borderWidth: 1.5,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  otherMonth: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.6,
  },
});
