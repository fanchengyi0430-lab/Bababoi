import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, type AccentName } from '@/constants/theme';
import { useAccents, useTheme } from '@/hooks/use-theme';
import { monthNames } from '@/lib/dates';

type MonthChoiceProps = {
  /** The month chosen so far (1 to 12), if any. */
  chosen: number | null;
  /** A month to draw a ring around (this month, say), if any. */
  ringed?: number | null;
  tint?: AccentName;
  /** What a screen reader says for a month; its full name unless given. */
  labelOf?: (month: number) => string;
  onChoose: (month: number) => void;
};

const ROWS = [
  [1, 2, 3, 4],
  [5, 6, 7, 8],
  [9, 10, 11, 12],
];

/** The twelve months as a small grid to tap one from. */
export function MonthChoice({ chosen, ringed = null, tint = 'pink', labelOf, onChoose }: MonthChoiceProps) {
  const theme = useTheme();
  const { soft, strong } = useAccents()[tint];
  const short = monthNames('short');
  const long = monthNames('long');

  return (
    <View style={styles.grid}>
      {ROWS.map((row) => (
        <View key={row[0]} style={styles.row}>
          {row.map((month) => {
            const isChosen = month === chosen;
            return (
              <Pressable
                key={month}
                accessibilityRole="button"
                accessibilityLabel={labelOf ? labelOf(month) : long[month - 1]}
                accessibilityState={{ selected: isChosen }}
                onPress={() => onChoose(month)}
                style={({ pressed }) => [
                  styles.month,
                  { borderColor: month === ringed ? strong : theme.border },
                  isChosen && { backgroundColor: soft, borderColor: soft },
                  pressed && styles.pressed,
                ]}>
                <ThemedText type={isChosen ? 'smallBold' : 'small'} style={isChosen && { color: strong }}>
                  {short[month - 1]}
                </ThemedText>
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
    gap: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  month: {
    flex: 1,
    minWidth: 0,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.pill,
    borderWidth: 1.5,
  },
  pressed: {
    opacity: 0.6,
  },
});
