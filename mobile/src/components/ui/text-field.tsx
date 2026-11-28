import { useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type TextFieldProps = TextInputProps & {
  label: string;
  /** Shown in red under the field; also turns the border red. */
  error?: string | null;
  /** Quiet helper line under the field (hidden while an error shows). */
  hint?: string;
  /** Leave the label off the screen (screen readers still read it). Use with a placeholder. */
  hideLabel?: boolean;
};

export function TextField({ label, error, hint, hideLabel = false, style, onFocus, onBlur, ...inputProps }: TextFieldProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);

  const borderColor = error ? theme.danger : focused ? theme.accent : theme.border;

  return (
    <View style={styles.wrapper}>
      {!hideLabel && (
        <ThemedText type="label" themeColor="textSecondary" style={styles.inset}>
          {label}
        </ThemedText>
      )}
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.textSecondary}
        selectionColor={theme.accent}
        {...inputProps}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundInput, borderColor }, style]}
      />
      {error ? (
        <ThemedText type="small" themeColor="danger" style={styles.inset}>
          {error}
        </ThemedText>
      ) : hint ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.inset}>
          {hint}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: Spacing.two,
  },
  // Lines the label and helper text up with the text inside the rounded field.
  inset: {
    paddingHorizontal: Spacing.two,
  },
  input: {
    minHeight: 54,
    paddingHorizontal: 20,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
    fontFamily: Fonts.body,
    fontSize: 16,
  },
});
