import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { SolidHeart as Heart, SolidStar } from '@/components/ui/solid-shapes';
import { Radius, Spacing, type AccentName } from '@/constants/theme';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { useAccents, useTheme } from '@/hooks/use-theme';

// Phones run these on the graphics thread; a browser has no such thing.
const USE_NATIVE_DRIVER = Platform.OS !== 'web';

export type TwoTicksKind = 'done' | 'remove' | 'favourite';

/** One person's mark: the word under it, their colour, and whether it is on. */
export type TickSide = { label: string; tint: AccentName; on: boolean };

type TwoTicksProps = {
  /**
   * done: two ticks joined by a heart, for finishing a to-do.
   * remove: two bins, for agreeing to take something out of the journal.
   * favourite: two hearts joined by a star, for picking a journal entry as a favourite.
   */
  kind: TwoTicksKind;
  /** The person holding the phone, drawn on the left. */
  me: TickSide;
  /** Their partner, on the right. Their mark can only be looked at. */
  partner: TickSide;
  /** Switches your own mark on or off. Leave out when nothing can be changed any more. */
  onToggleMine?: () => void;
  /** What the marks are about (a to-do's title, say), so a screen reader can say so. */
  about: string;
  size?: 'regular' | 'compact';
};

const SIZES = {
  regular: { mark: 48, centre: 30 },
  compact: { mark: 36, centre: 24 },
} as const;

const LINK_THICKNESS = 5;

/** What each person's mark is drawn as. */
const MARK_ICONS: Record<TwoTicksKind, AppIconName | 'solidHeart'> = {
  done: 'tick',
  remove: 'bin',
  favourite: 'solidHeart',
};

/**
 * Two marks, one for each of you, that both have to be on. Yours is the one you tap; your
 * partner's lights up when they tap theirs on their phone. A line runs from each lit mark to
 * the middle, and when the two lines meet the middle lights up too.
 *
 * A mark pops when it comes on, yours asks to be tapped with a slow ring while your partner is
 * waiting for you, and the heart beats when you have both ticked. With "reduce motion" on,
 * everything simply changes colour.
 */
export function TwoTicks({ kind, me, partner, onToggleMine, about, size = 'regular' }: TwoTicksProps) {
  const theme = useTheme();
  const { mark, centre } = SIZES[size];
  const both = me.on && partner.on;
  const icon = MARK_ICONS[kind];
  const what = kind === 'done' ? 'tick' : kind === 'favourite' ? 'heart' : 'request to remove';

  return (
    <View style={[styles.band, { backgroundColor: theme.backgroundInput, borderColor: both ? theme.accent : theme.border }]}>
      <Mark
        icon={icon}
        side={me}
        diameter={mark}
        inviting={partner.on && !me.on && onToggleMine !== undefined}
        onPress={onToggleMine}
        spokenLabel={`Your ${what}: ${about}`}
      />
      <Link on={me.on} tint={me.tint} from="left" top={(mark - LINK_THICKNESS) / 2} />
      <Centre kind={kind} lit={both} box={centre} top={(mark - centre) / 2} sparkTints={[me.tint, partner.tint]} />
      <Link on={partner.on} tint={partner.tint} from="right" top={(mark - LINK_THICKNESS) / 2} />
      <Mark
        icon={icon}
        side={partner}
        diameter={mark}
        inviting={false}
        spokenLabel={`${partner.label}: ${what} ${partner.on ? 'on' : 'not on yet'}. ${about}`}
      />
    </View>
  );
}

type MarkProps = {
  icon: AppIconName | 'solidHeart';
  side: TickSide;
  diameter: number;
  /** A slow ring around it: the other person is waiting for this one. */
  inviting: boolean;
  /** Leave out for a mark that can only be looked at. */
  onPress?: () => void;
  spokenLabel: string;
};

function Mark({ icon, side, diameter, inviting, onPress, spokenLabel }: MarkProps) {
  const theme = useTheme();
  const { soft, strong } = useAccents()[side.tint];
  const reduceMotion = useReduceMotion();
  const { on } = side;

  const [scale] = useState(() => new Animated.Value(1));
  // 0 to 1: a ring that grows out of the mark and fades.
  const [ring] = useState(() => new Animated.Value(0));
  const wasOn = useRef(on);

  // Pop when it comes on; a small dip when it goes off.
  useEffect(() => {
    if (wasOn.current === on) {
      return;
    }
    wasOn.current = on;
    if (reduceMotion) {
      return;
    }

    scale.setValue(on ? 0.55 : 0.85);
    const moves = [
      Animated.spring(scale, { toValue: 1, friction: on ? 3.2 : 6, tension: 150, useNativeDriver: USE_NATIVE_DRIVER }),
    ];
    if (on) {
      ring.setValue(0);
      moves.push(
        Animated.timing(ring, { toValue: 1, duration: 560, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE_DRIVER }),
      );
    }
    const motion = Animated.parallel(moves);
    motion.start();

    return () => {
      motion.stop();
      scale.setValue(1);
      ring.setValue(0);
    };
  }, [on, reduceMotion, ring, scale]);

  // While the other person is waiting for you: the ring again and again, slowly.
  useEffect(() => {
    if (!inviting || reduceMotion) {
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(ring, { toValue: 1, duration: 1200, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.delay(500),
      ]),
    );
    loop.start();

    return () => {
      loop.stop();
      ring.setValue(0);
    };
  }, [inviting, reduceMotion, ring]);

  const round = { width: diameter, height: diameter, borderRadius: diameter / 2 };

  const face = (
    <>
      <View style={round}>
        <Animated.View
          style={[
            styles.ring,
            round,
            {
              borderColor: strong,
              opacity: ring.interpolate({ inputRange: [0, 0.05, 1], outputRange: [0, 0.55, 0] }),
              transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.75] }) }],
            },
          ]}
        />
        <Animated.View
          style={[
            styles.mark,
            round,
            {
              borderColor: strong,
              // On: filled with the person's colour. Off: yours is a soft button, theirs a dashed outline.
              backgroundColor: on ? strong : onPress ? soft : 'transparent',
              borderStyle: on || onPress ? 'solid' : 'dashed',
              transform: [{ scale }],
            },
          ]}>
          {icon === 'solidHeart' ? (
            <View style={on ? undefined : styles.ghost}>
              <Heart size={Math.round(diameter * 0.5)} colour={on ? theme.backgroundElement : strong} />
            </View>
          ) : (
            <AppIcon
              name={icon}
              size={Math.round(diameter * 0.5)}
              tint={on ? theme.backgroundElement : strong}
              style={on ? undefined : styles.ghost}
            />
          )}
        </Animated.View>
      </View>
      <ThemedText type="smallBold" numberOfLines={1} style={{ color: strong }}>
        {side.label}
      </ThemedText>
    </>
  );

  if (!onPress) {
    return (
      <View accessible role="img" aria-label={spokenLabel} style={[styles.person, { minWidth: diameter + Spacing.three }]}>
        {face}
      </View>
    );
  }

  return (
    <Pressable
      role="checkbox"
      aria-checked={on}
      aria-label={spokenLabel}
      onPress={onPress}
      hitSlop={10}
      style={({ pressed }) => [styles.person, { minWidth: diameter + Spacing.three }, pressed && styles.pressed]}>
      {face}
    </Pressable>
  );
}

type LinkProps = {
  on: boolean;
  tint: AccentName;
  /** The side its mark is on: the colour runs from there towards the middle. */
  from: 'left' | 'right';
  top: number;
};

/** The line from one mark to the middle. It fills with that person's colour when their mark is on. */
function Link({ on, tint, from, top }: LinkProps) {
  const theme = useTheme();
  const { strong } = useAccents()[tint];
  const reduceMotion = useReduceMotion();
  const [fill] = useState(() => new Animated.Value(on ? 1 : 0));

  useEffect(() => {
    const target = on ? 1 : 0;
    if (reduceMotion) {
      fill.setValue(target);
      return;
    }
    const motion = Animated.timing(fill, {
      toValue: target,
      duration: on ? 420 : 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    motion.start();

    return () => motion.stop();
  }, [fill, on, reduceMotion]);

  return (
    <View style={[styles.link, { marginTop: top, backgroundColor: theme.border }]}>
      <Animated.View
        style={[
          styles.linkFill,
          {
            backgroundColor: strong,
            transformOrigin: from,
            // Never quite zero: some phones dislike a scale of exactly 0.
            transform: [{ scaleX: fill.interpolate({ inputRange: [0, 1], outputRange: [0.0001, 1] }) }],
          },
        ]}
      />
    </View>
  );
}

// Where the little hearts fly when you have both ticked: a direction in degrees (0 is to the
// right, -90 is straight up) and how far, in pixels.
const SPARKS = [
  { angle: -155, far: 30 },
  { angle: -115, far: 36 },
  { angle: -65, far: 36 },
  { angle: -25, far: 30 },
  { angle: 35, far: 24 },
  { angle: 145, far: 24 },
] as const;

type CentreProps = {
  kind: TwoTicksKind;
  /** Both marks are on. */
  lit: boolean;
  box: number;
  top: number;
  /** The two people's colours, for the little hearts. */
  sparkTints: readonly [AccentName, AccentName];
};

/**
 * The middle, where the two lines meet: a heart for "done" and a star for a favourite (they
 * beat when you have both tapped), a bin for removing.
 */
function Centre({ kind, lit, box, top, sparkTints }: CentreProps) {
  const theme = useTheme();
  const accents = useAccents();
  const reduceMotion = useReduceMotion();
  const [beat] = useState(() => new Animated.Value(1));
  // 0 to 1: the little hearts flying out.
  const [burst] = useState(() => new Animated.Value(0));
  const wasLit = useRef(lit);

  useEffect(() => {
    if (wasLit.current === lit) {
      return;
    }
    wasLit.current = lit;
    if (!lit || reduceMotion || kind === 'remove') {
      return;
    }

    const to = (toValue: number, duration: number) =>
      Animated.timing(beat, { toValue, duration, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE_DRIVER });
    burst.setValue(0);
    const motion = Animated.parallel([
      Animated.sequence([to(1.55, 150), to(1, 170), to(1.3, 150), to(1, 220)]),
      Animated.timing(burst, { toValue: 1, duration: 950, easing: Easing.out(Easing.cubic), useNativeDriver: USE_NATIVE_DRIVER }),
    ]);
    motion.start();

    return () => {
      motion.stop();
      beat.setValue(1);
      burst.setValue(0);
    };
  }, [beat, burst, kind, lit, reduceMotion]);

  const litColour = kind === 'remove' ? accents.peach.strong : theme.accent;

  return (
    <View style={[styles.centre, { width: box, height: box, marginTop: top }]} aria-hidden>
      {kind !== 'remove' &&
        SPARKS.map(({ angle, far }, index) => {
          const radians = (angle * Math.PI) / 180;
          return (
            <Animated.View
              key={index}
              style={[
                styles.spark,
                {
                  opacity: burst.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 1, 0] }),
                  transform: [
                    { translateX: burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(radians) * far] }) },
                    { translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(radians) * far] }) },
                    { scale: burst.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0.3, 1, 0.8] }) },
                  ],
                },
              ]}>
              <Heart size={11} colour={accents[sparkTints[index % 2]].strong} />
            </Animated.View>
          );
        })}
      <Animated.View style={{ transform: [{ scale: beat }] }}>
        {kind === 'done' ? (
          <Heart size={box - 4} colour={lit ? litColour : theme.border} />
        ) : kind === 'favourite' ? (
          <SolidStar size={box} colour={lit ? litColour : theme.border} />
        ) : (
          <AppIcon name="bin" size={box - 4} tint={lit ? litColour : theme.border} />
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  band: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
    paddingVertical: Spacing.two + Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: 1.5,
  },
  person: {
    alignItems: 'center',
    gap: Spacing.one,
    maxWidth: 112,
  },
  ring: {
    position: 'absolute',
    borderWidth: 2,
    pointerEvents: 'none',
  },
  mark: {
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghost: {
    opacity: 0.35,
  },
  link: {
    flex: 1,
    height: LINK_THICKNESS,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  linkFill: {
    ...StyleSheet.absoluteFill,
    borderRadius: Radius.pill,
  },
  centre: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  spark: {
    position: 'absolute',
    pointerEvents: 'none',
  },
  pressed: {
    opacity: 0.75,
  },
});
