import { LinearGradient } from 'expo-linear-gradient';
import { type PropsWithChildren } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FallingStickers } from '@/components/ui/falling-stickers';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useGradients, useTheme } from '@/hooks/use-theme';

type ScreenProps = PropsWithChildren<{
  /** Set on screens shown inside the tab bar so content clears it. */
  inTabs?: boolean;
  /** Centre the content vertically (sign-in style screens). */
  centered?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}>;

/**
 * The frame every screen sits in: the pink page gradient, three soft candy-coloured "clouds",
 * the stickers drifting down behind the content, safe-area padding, scrolling, keyboard
 * avoidance, and a phone-width column on wide displays.
 */
export function Screen({ children, inTabs = false, centered = false, contentStyle }: ScreenProps) {
  const theme = useTheme();
  const gradients = useGradients();

  return (
    <View style={styles.root}>
      <LinearGradient colors={gradients.background} style={StyleSheet.absoluteFill} />
      <View style={[styles.cloud, styles.cloudTop, { backgroundColor: theme.cloudButter }]} />
      <View style={[styles.cloud, styles.cloudMiddle, { backgroundColor: theme.cloudLilac }]} />
      <View style={[styles.cloud, styles.cloudBottom, { backgroundColor: theme.cloudMint }]} />
      <FallingStickers />

      <SafeAreaView style={styles.fill} edges={inTabs ? ['top'] : ['top', 'bottom']}>
        <KeyboardAvoidingView style={styles.fill} behavior="padding">
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.scrollContent,
              centered && styles.centered,
              inTabs && { paddingBottom: BottomTabInset + Spacing.four },
            ]}>
            <View style={[styles.column, contentStyle]}>{children}</View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
  },
  fill: {
    flex: 1,
  },
  // Decorative only: big translucent circles that never catch touches.
  cloud: {
    position: 'absolute',
    borderRadius: 999,
    pointerEvents: 'none',
  },
  cloudTop: {
    width: 240,
    height: 240,
    top: -80,
    right: -80,
  },
  cloudMiddle: {
    width: 170,
    height: 170,
    top: '40%',
    left: -90,
  },
  cloudBottom: {
    width: 280,
    height: 280,
    bottom: -130,
    right: -100,
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.four,
  },
  centered: {
    justifyContent: 'center',
  },
  column: {
    width: '100%',
    maxWidth: MaxContentWidth,
    gap: Spacing.four,
  },
});
