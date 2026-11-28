import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { Radius, type ThemeColor } from '@/constants/theme';
import { useGradients, useTheme } from '@/hooks/use-theme';

type IconButtonProps = {
  icon: AppIconName;
  /** What the button does, in words. Read out by screen readers; never shown. */
  label: string;
  onPress?: () => void;
  /**
   * filled: a round pink button for a main action.
   * soft: a pale round button that stands out gently on the page background.
   * quiet: just the icon, for small side actions inside a card.
   */
  variant?: 'filled' | 'soft' | 'quiet';
  /** The icon's colour on a quiet button, when it should not be the usual grey. */
  iconColor?: ThemeColor;
  size?: number;
  loading?: boolean;
  disabled?: boolean;
};

/** A round button that shows only an icon. */
export function IconButton({
  icon,
  label,
  onPress,
  variant = 'quiet',
  iconColor = 'textSecondary',
  size = variant === 'filled' ? 54 : 36,
  loading = false,
  disabled = false,
}: IconButtonProps) {
  const theme = useTheme();
  const gradients = useGradients();
  const inactive = disabled || loading;
  const filled = variant === 'filled';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      // Small buttons still get a comfortable area to tap.
      hitSlop={filled ? 0 : 8}
      style={({ pressed }) => [
        styles.base,
        { width: size, height: size },
        filled && { boxShadow: `0 6px 16px ${theme.shadow}` },
        variant === 'soft' && { backgroundColor: theme.backgroundElement, boxShadow: `0 4px 12px ${theme.shadow}` },
        pressed && styles.pressed,
        inactive && styles.inactive,
      ]}>
      {filled && (
        <LinearGradient
          colors={gradients.button}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFill, styles.fill]}
        />
      )}
      {loading ? (
        <ActivityIndicator color={theme[filled ? 'onAccent' : 'textSecondary']} />
      ) : (
        <AppIcon
          name={icon}
          size={Math.round(size * (variant === 'quiet' ? 0.56 : 0.48))}
          color={filled ? 'onAccent' : variant === 'soft' ? 'accent' : iconColor}
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fill: {
    borderRadius: Radius.pill,
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.94 }],
  },
  inactive: {
    opacity: 0.5,
  },
});
