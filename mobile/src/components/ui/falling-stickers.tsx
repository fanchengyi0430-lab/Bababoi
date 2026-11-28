import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';

import { type StickerName } from '@/components/ui/sticker';
import { StickerArtView } from '@/features/stickers/sticker-art';
import { mixStickers, type SlotFill, type StickerArt } from '@/features/stickers/sticker-mix';
import { useStickerPool } from '@/features/stickers/stickers-provider';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useReduceMotion } from '@/hooks/use-reduce-motion';

/**
 * One place in the fall.
 *   fills    what falls there: 'drawn' is always the drawing named in `name`; 'word' is a
 *            sticker brought out by the journal's words, and 'photo' a round cut-out of one of
 *            the journal's photos. Where the journal has nothing for a 'word' or 'photo' place,
 *            its `name` drawing falls there instead.
 *   name     the drawing that belongs to the place
 *   x        where across the screen it falls: 0 is the left edge, 1 the right
 *   size     in pixels
 *   seconds  how long one trip from top to bottom takes
 *   start    how far down it already is when the screen opens (0 top, 1 bottom), so the
 *            screen is sprinkled from the first moment instead of starting empty
 *   sway     how far it drifts left and right, in pixels
 *   rock     the two angles it rocks between, in degrees
 */
type Faller = {
  fills: SlotFill;
  name: StickerName;
  x: number;
  size: number;
  seconds: number;
  start: number;
  sway: number;
  rock: readonly [number, number];
};

// Tune the sprinkle here: add, remove or resize rows, or change what a row is for. Every
// drawing has a 'drawn' place of its own, so all seven always fall whatever the journal adds.
const FALLERS: readonly Faller[] = [
  { fills: 'drawn', name: 'dog', x: 0.04, size: 50, seconds: 16, start: 0.12, sway: 12, rock: [-14, 12] },
  { fills: 'word', name: 'broccoli', x: 0.2, size: 42, seconds: 20, start: 0.64, sway: 8, rock: [10, -16] },
  { fills: 'photo', name: 'iceCream', x: 0.35, size: 48, seconds: 14, start: 0.36, sway: 14, rock: [-10, 12] },
  { fills: 'drawn', name: 'protein', x: 0.5, size: 44, seconds: 18, start: 0.84, sway: 10, rock: [12, -8] },
  { fills: 'word', name: 'hiking', x: 0.65, size: 46, seconds: 22, start: 0.24, sway: 9, rock: [-8, 6] },
  { fills: 'photo', name: 'steak', x: 0.8, size: 46, seconds: 15, start: 0.56, sway: 13, rock: [16, -12] },
  { fills: 'drawn', name: 'card', x: 0.95, size: 42, seconds: 17, start: 0.04, sway: 11, rock: [-22, 18] },
  { fills: 'drawn', name: 'iceCream', x: 0.12, size: 34, seconds: 24, start: 0.92, sway: 7, rock: [14, -6] },
  { fills: 'word', name: 'card', x: 0.28, size: 36, seconds: 19, start: 0.46, sway: 9, rock: [20, -14] },
  { fills: 'word', name: 'dog', x: 0.58, size: 36, seconds: 21, start: 0.72, sway: 10, rock: [8, -14] },
  { fills: 'drawn', name: 'steak', x: 0.43, size: 34, seconds: 23, start: 0.02, sway: 8, rock: [-12, 10] },
  { fills: 'drawn', name: 'broccoli', x: 0.88, size: 34, seconds: 25, start: 0.4, sway: 8, rock: [-16, 10] },
  { fills: 'drawn', name: 'hiking', x: 0.73, size: 36, seconds: 20, start: 0.88, sway: 9, rock: [10, -8] },
  { fills: 'photo', name: 'protein', x: 0.1, size: 44, seconds: 19, start: 0.3, sway: 10, rock: [-10, 14] },
];

const FILLS = FALLERS.map((spec) => spec.fills);

// Phones move the stickers on the graphics thread, so they stay smooth while the app is busy.
// A browser has no such thing.
const USE_NATIVE_DRIVER = Platform.OS !== 'web';

type FallingStickerProps = {
  spec: Faller;
  /** What falls in this place right now. */
  art: StickerArt;
  fieldWidth: number;
  fieldHeight: number;
  moving: boolean;
};

function FallingSticker({ spec, art, fieldWidth, fieldHeight, moving }: FallingStickerProps) {
  // 0 = just above the top of the screen, 1 = just below the bottom.
  // (Held in state rather than React Native's useAnimatedValue, which browsers do not have.)
  const [progress] = useState(() => new Animated.Value(spec.start));
  // Where it was when it last stopped, so it carries on from there instead of jumping back.
  const pausedAt = useRef(spec.start);

  useEffect(() => {
    if (!moving) {
      return;
    }

    let cancelled = false;

    // Fall the rest of the way down, then start again from the top, forever.
    const fallFrom = (from: number) => {
      progress.setValue(from);
      Animated.timing(progress, {
        toValue: 1,
        duration: spec.seconds * 1000 * (1 - from),
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      }).start(({ finished }) => {
        if (finished && !cancelled) {
          fallFrom(0);
        }
      });
    };
    fallFrom(pausedAt.current < 1 ? pausedAt.current : 0);

    return () => {
      cancelled = true;
      progress.stopAnimation((reached) => {
        pausedAt.current = reached;
      });
    };
  }, [moving, progress, spec]);

  const [tiltA, tiltB] = spec.rock;
  const quarters = [0, 0.25, 0.5, 0.75, 1];

  return (
    <Animated.View
      style={[
        styles.sticker,
        {
          left: spec.x * (fieldWidth - spec.size),
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [-spec.size * 1.5, fieldHeight + spec.size * 0.5],
              }),
            },
            { translateX: progress.interpolate({ inputRange: quarters, outputRange: [0, spec.sway, 0, -spec.sway, 0] }) },
            {
              rotate: progress.interpolate({
                inputRange: quarters,
                outputRange: [`${tiltA}deg`, `${tiltB}deg`, `${tiltA}deg`, `${tiltB}deg`, `${tiltA}deg`],
              }),
            },
          ],
        },
      ]}>
      <StickerArtView art={art} size={spec.size} />
    </Animated.View>
  );
}

/**
 * The decoration behind every screen: little stickers drifting down, slowly and for ever. The
 * app's seven drawings always fall; among them fall stickers for what the journal mentions
 * (ramen, a hike, a birthday that is nearly here) and round cut-outs of its favourite photos.
 * Each screen makes its own pick when it opens, so the mix differs from screen to screen.
 *
 * They never catch touches, screen readers skip them, they pause while their screen is not
 * the one on show, and they stand still if the phone is set to reduce motion.
 */
export function FallingStickers() {
  const [field, setField] = useState({ width: 0, height: 0 });
  const focused = useIsFocused();
  const reduceMotion = useReduceMotion();
  const dark = useColorScheme() === 'dark';

  // This screen's own pick from what the journal offers. The seed is made once, so the pick
  // only changes when the journal does.
  const pool = useStickerPool();
  const [seed] = useState(() => Math.random());
  const mix = mixStickers(FILLS, pool, seed);

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.field, { opacity: dark ? 0.7 : 0.9 }]}
      onLayout={(event) => {
        // A screen that is put away can report no size at all (a browser does); keep the last
        // real one, so its stickers stay where they are until it comes back.
        const { width, height } = event.nativeEvent.layout;
        if (height > 0) {
          setField({ width, height });
        }
      }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden>
      {field.height > 0 &&
        FALLERS.map((spec, index) => (
          <FallingSticker
            key={index}
            spec={spec}
            art={mix[index] ?? { kind: 'drawn', name: spec.name }}
            fieldWidth={field.width}
            fieldHeight={field.height}
            moving={focused && !reduceMotion}
          />
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    overflow: 'hidden',
    pointerEvents: 'none',
  },
  sticker: {
    position: 'absolute',
    top: 0,
  },
});
