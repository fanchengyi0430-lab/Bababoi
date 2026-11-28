import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import { type StyleProp, type ViewStyle } from 'react-native';

import { type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * The app's icon set. Each entry pairs a Material Symbol (Android and web) with the matching
 * SF Symbol (iPhone), so screens ask for an icon by meaning and never by platform.
 */
const ICONS = {
  home: { md: 'home', sf: 'house' },
  journal: { md: 'calendar_month', sf: 'calendar' },
  lists: { md: 'checklist', sf: 'checklist' },
  projects: { md: 'flag', sf: 'flag' },
  request: { md: 'volunteer_activism', sf: 'heart.text.square' },
  link: { md: 'link', sf: 'link' },
  photo: { md: 'photo_camera', sf: 'camera' },
  info: { md: 'info', sf: 'info.circle' },
  warning: { md: 'error', sf: 'exclamationmark.circle' },
  check: { md: 'check_circle', sf: 'checkmark.circle' },
} as const satisfies Record<string, { md: AndroidSymbol; sf: SFSymbol }>;

export type AppIconName = keyof typeof ICONS;

/** The Material and SF Symbol names for an icon, for places (like the tab bar) that need them raw. */
export function iconSymbols(name: AppIconName) {
  return ICONS[name];
}

type AppIconProps = {
  name: AppIconName;
  size?: number;
  color?: ThemeColor;
  style?: StyleProp<ViewStyle>;
};

export function AppIcon({ name, size = 24, color = 'text', style }: AppIconProps) {
  const theme = useTheme();
  const { md, sf } = ICONS[name];

  return (
    <SymbolView
      name={{ ios: sf, android: md, web: md }}
      size={size}
      tintColor={theme[color]}
      style={style}
    />
  );
}
