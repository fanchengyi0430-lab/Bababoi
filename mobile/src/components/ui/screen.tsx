import { type PropsWithChildren } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';

type ScreenProps = PropsWithChildren<{
  /** Set on screens shown inside the tab bar so content clears it. */
  inTabs?: boolean;
  /** Centre the content vertically (sign-in style screens). */
  centered?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}>;

/**
 * The frame every screen sits in: themed background, safe-area padding, scrolling,
 * keyboard avoidance, and a phone-width column on wide displays.
 */
export function Screen({ children, inTabs = false, centered = false, contentStyle }: ScreenProps) {
  return (
    <ThemedView style={styles.fill}>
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
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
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
