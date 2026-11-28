import { ActivityIndicator, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { Radius, Spacing, type AccentName } from '@/constants/theme';
import { useAccents } from '@/hooks/use-theme';

type ChipButtonProps = {
  title: string;
  icon?: AppIconName;
  onPress?: () => void;
  /** Which candy colour it wears. */
  tint?: AccentName;
  /** filled: a soft block of colour. outline: just a ring, for the quieter choice beside a filled one. */
  variant?: 'filled' | 'outline';
  /** For a row of choices: marks this one as the chosen one (screen readers say so). */
  selected?: boolean;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** A small pill-shaped button for side actions and choices: "Agree", "Not yet", "Exact day". */
export function ChipButton({
  title,
  icon,
  onPress,
  tint = 'pink',
  variant = 'filled',
  selected,
  loading = false,
  disabled = false,
  style,
}: ChipButtonProps) {
  const { soft, strong } = useAccents()[tint];
  const inactive = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: inactive, busy: loading, selected }}
      disabled={inactive}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        styles.chip,
        variant === 'filled' ? { backgroundColor: soft, borderColor: soft } : { borderColor: soft },
        pressed && styles.pressed,
        inactive && styles.inactive,
        style,
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={strong} />
      ) : (
        <>
          {icon && <AppIcon name={icon} size={16} tint={strong} />}
          <ThemedText type="smallBold" numberOfLines={1} style={[styles.text, { color: strong }]}>
            {title}
          </ThemedText>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one + Spacing.half,
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
  },
  text: {
    flexShrink: 1,
  },
  pressed: {
    opacity: 0.75,
    transform: [{ scale: 0.97 }],
  },
  inactive: {
    opacity: 0.5,
  },
});
