import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * True when the phone is set to cut down on animation (Android: "Remove animations").
 * Decorative motion should stand still while this is on.
 */
export function useReduceMotion() {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let listening = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (listening) {
        setReduceMotion(enabled);
      }
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);

    return () => {
      listening = false;
      subscription.remove();
    };
  }, []);

  return reduceMotion;
}
