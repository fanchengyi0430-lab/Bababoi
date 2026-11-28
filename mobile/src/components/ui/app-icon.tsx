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
  photo: { md: 'photo_camera', sf: 'camera' },
  info: { md: 'info', sf: 'info.circle' },
  warning: { md: 'error', sf: 'exclamationmark.circle' },
  check: { md: 'check_circle', sf: 'checkmark.circle' },
  heart: { md: 'favorite', sf: 'heart' },
  /** A bare tick, for inside a checkbox. */
  tick: { md: 'check', sf: 'checkmark' },
  add: { md: 'add', sf: 'plus' },
  close: { md: 'close', sf: 'xmark' },
  expand: { md: 'keyboard_arrow_down', sf: 'chevron.down' },
  collapse: { md: 'keyboard_arrow_up', sf: 'chevron.up' },
  settings: { md: 'settings', sf: 'gearshape' },
  back: { md: 'arrow_back', sf: 'chevron.left' },
  previous: { md: 'chevron_left', sf: 'chevron.left' },
  next: { md: 'chevron_right', sf: 'chevron.right' },
  /** A due date. */
  due: { md: 'event', sf: 'calendar.badge.clock' },
  /** Waiting on someone. */
  waiting: { md: 'hourglass_top', sf: 'hourglass' },
  /** Both of you agreed. */
  finished: { md: 'done_all', sf: 'checkmark.circle.fill' },
  comment: { md: 'chat_bubble', sf: 'bubble.left' },
  send: { md: 'send', sf: 'paperplane.fill' },
  /** The recycle bin, and taking something back out of it. */
  bin: { md: 'delete', sf: 'trash' },
  restore: { md: 'restore_from_trash', sf: 'arrow.uturn.backward' },
  edit: { md: 'edit', sf: 'pencil' },
  /** Show another one. */
  refresh: { md: 'refresh', sf: 'arrow.clockwise' },
  /** A place. */
  place: { md: 'location_on', sf: 'mappin.and.ellipse' },
  // The journal
  addPhoto: { md: 'add_photo_alternate', sf: 'photo.badge.plus' },
  note: { md: 'edit_note', sf: 'square.and.pencil' },
  /** Save a photo to this phone. */
  save: { md: 'download', sf: 'square.and.arrow.down' },
  /** The bell that nudges your partner about something, and the same bell just rung. */
  nudge: { md: 'notifications', sf: 'bell' },
  nudged: { md: 'notifications_active', sf: 'bell.and.waves.left.and.right' },
  // Special days on the calendar
  birthday: { md: 'cake', sf: 'birthday.cake' },
  star: { md: 'star', sf: 'star' },
  holiday: { md: 'celebration', sf: 'party.popper' },
} as const satisfies Record<string, { md: AndroidSymbol; sf: SFSymbol }>;

export type AppIconName = keyof typeof ICONS;

/** The Material and SF Symbol names for an icon, for places (like the tab bar) that need them raw. */
export function iconSymbols(name: AppIconName) {
  return ICONS[name];
}

type AppIconProps = {
  name: AppIconName;
  size?: number;
  /** One of the theme's named colours. */
  color?: ThemeColor;
  /** An exact colour (for example a candy accent's `strong` shade). Wins over `color`. */
  tint?: string;
  style?: StyleProp<ViewStyle>;
};

export function AppIcon({ name, size = 24, color = 'text', tint, style }: AppIconProps) {
  const theme = useTheme();
  const { md, sf } = ICONS[name];

  return (
    <SymbolView
      name={{ ios: sf, android: md, web: md }}
      size={size}
      tintColor={tint ?? theme[color]}
      style={style}
    />
  );
}
