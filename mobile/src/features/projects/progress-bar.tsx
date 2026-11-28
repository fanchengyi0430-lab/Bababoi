import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { PillarTint, Radius, type AccentName } from '@/constants/theme';
import { percentOf } from '@/features/projects/projects';
import { useAccents } from '@/hooks/use-theme';
import { useReduceMotion } from '@/hooks/use-reduce-motion';

type ProgressBarProps = {
  /** How far along, from 0 to 1. */
  progress: number;
  /** What the bar measures, for screen readers: "Gym together". */
  label: string;
  tint?: AccentName;
  height?: number;
};

/** A rounded bar that fills from the left. It slides to its new length when the number changes. */
export function ProgressBar({ progress, label, tint = PillarTint.projects, height = 14 }: ProgressBarProps) {
  const { soft, strong } = useAccents()[tint];
  const still = useReduceMotion();
  const filled = useSharedValue(progress);

  useEffect(() => {
    filled.set(still ? progress : withTiming(progress, { duration: 500 }));
  }, [filled, progress, still]);

  const fill = useAnimatedStyle(() => ({ width: `${Math.min(1, Math.max(0, filled.get())) * 100}%` }));

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: percentOf(progress) }}
      style={[styles.track, { height, backgroundColor: soft }]}>
      <Animated.View style={[styles.fill, { backgroundColor: strong }, fill]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: Radius.pill,
    // Never so short that its rounded end disappears once something has been done.
    minWidth: 0,
  },
});
