import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { IconBadge } from '@/components/ui/icon-badge';
import { Spacing, type AccentName } from '@/constants/theme';
import { type Occasion } from '@/features/special-days/special-days';
import { formatDay } from '@/lib/dates';

/** The little picture for each kind of special day. */
export const OCCASION_ICONS: Record<Occasion['kind'], AppIconName> = {
  birthday: 'birthday',
  anniversary: 'heart',
  other: 'star',
  holiday: 'holiday',
};

/** The couple's own days wear pink; holidays wear butter. */
export function occasionTint(kind: Occasion['kind']): AccentName {
  return kind === 'holiday' ? 'butter' : 'pink';
}

type OccasionLineProps = {
  occasion: Occasion;
  /** Leave the date off where the page already says which day it is. */
  showDate?: boolean;
  /** Makes the line a button (for one of the couple's own days, to change it). */
  onPress?: () => void;
};

/** One special day or holiday as a line: its picture, its name ("turns 28" added when known), and its date. */
export function OccasionLine({ occasion, showDate = true, onPress }: OccasionLineProps) {
  const date = formatDay(occasion.date);
  const words = occasion.detail ? `${occasion.name}, ${occasion.detail}` : occasion.name;

  const line = (
    <View style={styles.line}>
      <IconBadge icon={OCCASION_ICONS[occasion.kind]} tint={occasionTint(occasion.kind)} size={30} />
      <ThemedText type="small" style={styles.name} numberOfLines={2}>
        <ThemedText type="smallBold">{occasion.name}</ThemedText>
        {occasion.detail ? `  ·  ${occasion.detail}` : ''}
      </ThemedText>
      {showDate && (
        <ThemedText type="small" themeColor="textSecondary">
          {date}
        </ThemedText>
      )}
      {onPress && <AppIcon name="next" size={18} color="textSecondary" />}
    </View>
  );

  if (!onPress) {
    return (
      <View accessible accessibilityLabel={showDate ? `${date}: ${words}` : words}>
        {line}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${showDate ? `${date}: ` : ''}${words}. Change this special day`}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => pressed && styles.pressed}>
      {line}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  name: {
    flex: 1,
  },
  pressed: {
    opacity: 0.6,
  },
});
