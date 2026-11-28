import { type PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type NoticeProps = PropsWithChildren<{
  /** info: neutral explanation. error: something went wrong. success: something worked. */
  tone?: 'info' | 'error' | 'success';
}>;

/** An inline message bubble for explanations, errors and confirmations. */
export function Notice({ tone = 'info', children }: NoticeProps) {
  const theme = useTheme();
  const color = tone === 'error' ? 'danger' : tone === 'success' ? 'success' : 'accent';
  const icon = tone === 'error' ? 'warning' : tone === 'success' ? 'check' : 'info';

  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      style={[
        styles.notice,
        { backgroundColor: theme.backgroundElement, borderColor: tone === 'info' ? theme.border : theme[color] },
      ]}>
      <AppIcon name={icon} size={20} color={color} style={styles.icon} />
      <ThemedText type="small" style={styles.text}>
        {children}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: 1.5,
  },
  icon: {
    marginTop: 1,
  },
  text: {
    flex: 1,
  },
});
