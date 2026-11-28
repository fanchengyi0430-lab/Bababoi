import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ChipButton } from '@/components/ui/chip-button';
import { IconButton } from '@/components/ui/icon-button';
import { MonthChoice } from '@/components/ui/month-choice';
import { Spacing, type AccentName } from '@/constants/theme';
import { dateKeyOf, monthNames, startOfMonth, todayKey, type DateKey } from '@/lib/dates';

type MonthYearPickerProps = {
  /** Any day in the month showing now. */
  month: DateKey;
  tint?: AccentName;
  /** Called with the first day of the month that was tapped. */
  onChoose: (month: DateKey) => void;
};

const FIRST_YEAR = 1900;
const LAST_YEAR = 2200;

/** Jump to any month: step to the year, then tap the month. */
export function MonthYearPicker({ month, tint = 'pink', onChoose }: MonthYearPickerProps) {
  const shownYear = Number(month.slice(0, 4));
  const shownMonth = Number(month.slice(5, 7));
  const thisMonth = startOfMonth(todayKey());
  const thisYear = Number(thisMonth.slice(0, 4));

  const [year, setYear] = useState(shownYear);
  const long = monthNames('long');

  return (
    <View style={styles.picker}>
      <View style={styles.yearRow}>
        <IconButton icon="previous" label="The year before" size={40} onPress={() => setYear(year - 1)} disabled={year <= FIRST_YEAR} />
        <ThemedText type="heading" style={styles.year} accessibilityLabel={`Year ${year}`} accessibilityLiveRegion="polite">
          {year}
        </ThemedText>
        <IconButton icon="next" label="The year after" size={40} onPress={() => setYear(year + 1)} disabled={year >= LAST_YEAR} />
      </View>

      <MonthChoice
        chosen={year === shownYear ? shownMonth : null}
        ringed={year === thisYear ? Number(thisMonth.slice(5, 7)) : null}
        tint={tint}
        labelOf={(choice) => `${long[choice - 1]} ${year}`}
        onChoose={(choice) => onChoose(dateKeyOf(year, choice, 1))}
      />

      {startOfMonth(month) !== thisMonth && (
        <ChipButton title="Back to this month" tint={tint} variant="outline" onPress={() => onChoose(thisMonth)} style={styles.back} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  picker: {
    gap: Spacing.three,
  },
  yearRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  year: {
    flex: 1,
    textAlign: 'center',
  },
  back: {
    alignSelf: 'center',
  },
});
