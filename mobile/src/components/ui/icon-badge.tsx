import { StyleSheet, View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { Radius, type AccentName } from '@/constants/theme';
import { useAccents, useTheme } from '@/hooks/use-theme';

type IconBadgeProps = {
  icon: AppIconName;
  /** Which candy colour to use. Each part of the app has its own: see `PillarTint` in the theme. */
  tint?: AccentName;
  size?: number;
  /** Adds a pale ring around the badge, like the edge of a sticker. */
  ring?: boolean;
};

/** An icon on a round, softly coloured badge. */
export function IconBadge({ icon, tint = 'pink', size = 48, ring = false }: IconBadgeProps) {
  const theme = useTheme();
  const { soft, strong } = useAccents()[tint];

  return (
    <View
      style={[
        styles.badge,
        { width: size, height: size, backgroundColor: soft },
        ring && { borderWidth: 4, borderColor: theme.backgroundElement },
      ]}>
      <AppIcon name={icon} size={Math.round(size * 0.44)} tint={strong} />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
