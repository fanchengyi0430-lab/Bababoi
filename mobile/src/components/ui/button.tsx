import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useGradients, useTheme } from '@/hooks/use-theme';

type ButtonProps = {
  title: string;
  onPress?: () => void;
  /** primary: the one main action on a screen. secondary: an alternative. ghost: a quiet text-only action. */
  variant?: 'primary' | 'secondary' | 'ghost';
  /** Shows a spinner and blocks presses while work is in flight. */
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** A fully rounded, squishy button. The primary one is filled with the pink gradient. */
export function Button({ title, onPress, variant = 'primary', loading = false, disabled = false, style }: ButtonProps) {
  const theme = useTheme();
  const gradients = useGradients();
  const inactive = disabled || loading;

  const textColor = variant === 'primary' ? 'onAccent' : variant === 'secondary' ? 'text' : 'accent';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        variant === 'primary' && { boxShadow: `0 6px 16px ${theme.shadow}` },
        variant === 'secondary' && {
          backgroundColor: theme.backgroundElement,
          borderWidth: 1.5,
          borderColor: theme.border,
        },
        variant === 'ghost' && styles.ghost,
        pressed && styles.pressed,
        inactive && styles.inactive,
        style,
      ]}>
      {variant === 'primary' && (
        <LinearGradient
          colors={gradients.button}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFill, styles.fill]}
        />
      )}
      {loading ? (
        <ActivityIndicator color={theme[textColor]} />
      ) : (
        <ThemedText type="heading" themeColor={textColor}>
          {title}
        </ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 54,
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fill: {
    borderRadius: Radius.pill,
  },
  ghost: {
    minHeight: 44,
  },
  // A little squish when pressed.
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.97 }],
  },
  inactive: {
    opacity: 0.5,
  },
});
