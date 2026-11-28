import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { Card } from '@/components/ui/card';
import { ChipButton } from '@/components/ui/chip-button';
import { Spacing, type AccentName } from '@/constants/theme';
import { useAccents, useTheme } from '@/hooks/use-theme';
import { formatDay, type DateKey } from '@/lib/dates';
import { countOf } from '@/lib/text';

/** Something the two of you finished, and the day it is filed under in the journal. */
export type FinishedThing = {
  id: string;
  title: string;
  date: DateKey;
  /** A quiet extra beside the date: where a project's number ended up, a to-do's place. */
  detail?: string | null;
};

type FinishedShelfProps = {
  /** What is on the shelf, most recently finished first. */
  items: FinishedThing[];
  /** What one of them is called, and several: "to-do", "to-dos". */
  one: string;
  many: string;
  tint: AccentName;
};

/** How many are listed before "Show all". */
const SHOWN_AT_FIRST = 8;

/**
 * What a page's things turn into once you have both ticked them: one line, closed, saying how
 * many there are; open, the list of them. Each one opens the journal page of the day it was
 * finished, where it is kept.
 */
export function FinishedShelf({ items, one, many, tint }: FinishedShelfProps) {
  const theme = useTheme();
  const { strong } = useAccents()[tint];
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);

  const count = items.length === 0 ? 'None yet' : countOf(items.length, one, many);
  const shown = all ? items : items.slice(0, SHOWN_AT_FIRST);

  return (
    <Card style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Finished together. ${count}`}
        aria-expanded={open}
        onPress={() => setOpen((showing) => !showing)}
        hitSlop={6}
        style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}>
        <AppIcon name="finished" size={18} tint={strong} />
        <ThemedText type="smallBold" themeColor="textSecondary" style={styles.toggleText}>
          {`Finished together  ·  ${count}`}
        </ThemedText>
        <AppIcon name={open ? 'collapse' : 'expand'} size={20} color="textSecondary" />
      </Pressable>

      {open && (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            {items.length === 0
              ? `Nothing here yet. Once you have both ticked one of your ${many}, it is kept in the journal, under that day, and listed here.`
              : 'Each one is kept in the journal, under the day you finished it. Tap one to open that page.'}
          </ThemedText>

          {shown.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`${item.title}. Finished together on ${formatDay(item.date)}. Open that page of the journal`}
              onPress={() => router.push({ pathname: '/day/[date]', params: { date: item.date } })}
              style={({ pressed }) => [styles.item, { borderTopColor: theme.border }, pressed && styles.pressed]}>
              <View style={styles.itemText}>
                <ThemedText type="smallBold" numberOfLines={2}>
                  {item.title}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {item.detail ? `${formatDay(item.date)}  ·  ${item.detail}` : formatDay(item.date)}
                </ThemedText>
              </View>
              <AppIcon name="journal" size={18} color="textSecondary" />
              <AppIcon name="next" size={20} color="textSecondary" />
            </Pressable>
          ))}

          {items.length > SHOWN_AT_FIRST && (
            <ChipButton
              title={all ? 'Show fewer' : `Show all ${items.length}`}
              tint={tint}
              variant="outline"
              onPress={() => setAll(!all)}
              style={styles.more}
            />
          )}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two + Spacing.one,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three + Spacing.one,
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  toggleText: {
    flex: 1,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingTop: Spacing.two + Spacing.one,
    borderTopWidth: 1,
  },
  itemText: {
    flex: 1,
    gap: 2,
  },
  more: {
    alignSelf: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
});
