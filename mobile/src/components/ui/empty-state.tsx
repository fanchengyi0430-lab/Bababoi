import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { type AppIconName } from '@/components/ui/app-icon';
import { IconBadge } from '@/components/ui/icon-badge';
import { Spacing, type AccentName } from '@/constants/theme';

type EmptyStateProps = {
  icon: AppIconName;
  /** The candy colour of the icon badge. */
  tint?: AccentName;
  title: string;
  body: string;
};

/** What a screen or section shows before it has any content. */
export function EmptyState({ icon, tint = 'pink', title, body }: EmptyStateProps) {
  return (
    <View style={styles.wrapper}>
      <View style={styles.badge}>
        <IconBadge icon={icon} tint={tint} size={80} ring />
      </View>
      <ThemedText type="heading" style={styles.centered}>
        {title}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary" style={styles.centered}>
        {body}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.four,
    paddingHorizontal: Spacing.three,
  },
  badge: {
    marginBottom: Spacing.two,
  },
  centered: {
    textAlign: 'center',
  },
});
