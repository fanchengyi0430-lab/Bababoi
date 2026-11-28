import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChipButton } from '@/components/ui/chip-button';
import { IconButton } from '@/components/ui/icon-button';
import { MonthGrid } from '@/components/ui/month-grid';
import { PillarTint, Spacing } from '@/constants/theme';
import { dueLabel, dueWindow, tidyDue, type Due } from '@/features/todos/todos';
import { addMonths, formatMonth, startOfMonth, todayKey, type DateKey } from '@/lib/dates';

type DuePickerProps = {
  visible: boolean;
  /** The due date chosen so far, if any. */
  value: Due | null;
  /** Called with the new choice, or null for "no due date". The picker then closes. */
  onChange: (due: Due | null) => void;
  /** Closed without choosing. */
  onClose: () => void;
};

const PRECISIONS: { value: Due['precision']; label: string }[] = [
  { value: 'day', label: 'Exact day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
];

/** What to do next, shown until a day has been tapped. */
const HINTS: Record<Due['precision'], string> = {
  day: 'Tap the day.',
  week: 'Roughly that week: tap any day in it.',
  month: 'Sometime that month: tap any day in it.',
};

/**
 * A pop-up calendar for a to-do's due date. The date can be exact, or rough: pick "Week" or
 * "Month" and tap any day in it.
 */
export function DuePicker({ visible, value, onChange, onClose }: DuePickerProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.center}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={[StyleSheet.absoluteFill, styles.backdrop]} />
        {/* Mounted only while open, so it starts from the current choice every time. */}
        {visible && <DueChoice value={value} onChange={onChange} />}
      </View>
    </Modal>
  );
}

function DueChoice({ value, onChange }: Pick<DuePickerProps, 'value' | 'onChange'>) {
  const [precision, setPrecision] = useState<Due['precision']>(value?.precision ?? 'day');
  const [day, setDay] = useState<DateKey | null>(value?.date ?? null);
  const [month, setMonth] = useState<DateKey>(startOfMonth(value?.date ?? todayKey()));

  const chosen: Due | null = day ? { date: day, precision } : null;
  const span = chosen ? dueWindow(chosen) : null;

  return (
    <Card style={styles.sheet}>
      <ThemedText type="heading">When is it due?</ThemedText>

      <View style={styles.precisions}>
        {PRECISIONS.map((option) => (
          <ChipButton
            key={option.value}
            title={option.label}
            tint={PillarTint.todos}
            variant={precision === option.value ? 'filled' : 'outline'}
            selected={precision === option.value}
            onPress={() => setPrecision(option.value)}
            style={styles.precision}
          />
        ))}
      </View>

      <View style={styles.monthRow}>
        <IconButton icon="previous" label="Previous month" size={40} onPress={() => setMonth(addMonths(month, -1))} />
        <ThemedText type="heading" style={styles.monthName}>
          {formatMonth(month, true)}
        </ThemedText>
        <IconButton icon="next" label="Next month" size={40} onPress={() => setMonth(addMonths(month, 1))} />
      </View>

      <MonthGrid
        month={month}
        chosenStart={span?.start}
        chosenEnd={span?.end}
        tint={PillarTint.todos}
        onPressDay={(pressed) => {
          setDay(pressed);
          // Tapping a greyed-out day from the month before or after jumps to that month.
          setMonth(startOfMonth(pressed));
        }}
      />

      <ThemedText type="small" themeColor="textSecondary" style={styles.summary}>
        {chosen ? dueLabel(chosen) : HINTS[precision]}
      </ThemedText>

      <View style={styles.actions}>
        <Button title="No due date" variant="secondary" onPress={() => onChange(null)} style={styles.action} />
        <Button title="Set" onPress={() => chosen && onChange(tidyDue(chosen))} disabled={!chosen} style={styles.action} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.three,
  },
  backdrop: {
    backgroundColor: 'rgba(40, 12, 26, 0.45)',
  },
  sheet: {
    width: '100%',
    maxWidth: 400,
    gap: Spacing.three,
  },
  precisions: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  precision: {
    flex: 1,
    paddingHorizontal: Spacing.two,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  monthName: {
    flex: 1,
    textAlign: 'center',
  },
  summary: {
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  action: {
    flex: 1,
    paddingHorizontal: Spacing.two,
  },
});
