import { LinearGradient } from 'expo-linear-gradient';
import { router, useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { Card } from '@/components/ui/card';
import { SolidHeart, SolidStar } from '@/components/ui/solid-shapes';
import { PillarTint, Radius, Spacing, type AccentName } from '@/constants/theme';
import { firstLine, isFavourite, photosInTurn, type JournalPhotoRow } from '@/features/journal/journal';
import { useJournal } from '@/features/journal/journal-provider';
import { PhotoImage } from '@/features/journal/photo-image';
import { FADE_MS as PHOTO_FADE_MS, photoAtBeat, useBeat } from '@/features/journal/use-beat';
import { firstPick, lookBackPool, nextTurn, PROMPTS, type LookBack, type Turn } from '@/features/look-back/look-back';
import { useTodos } from '@/features/todos/todos-provider';
import { useAccents, useGradients, useTheme } from '@/hooks/use-theme';
import { formatDay } from '@/lib/dates';
import { countOf } from '@/lib/text';

/** How long one pick stays up before the card moves on by itself. */
const TURN_MS = 20_000;
/** How long a new pick takes to fade in. */
const FADE_MS = 450;
/** One half of a favourite's twinkle: dim to bright, or bright to dim. */
const TWINKLE_MS = 900;

/**
 * Home's idea card. Under a question ("Feeling bored?") it shows one thing the two of you
 * already did, picked at random from every journal entry and every finished to-do, all equally
 * likely. It moves on by itself every so often, and the round button asks for another straight
 * away. An entry with several photos turns through them, the way a day on the calendar does. A
 * favourite comes with a candy ring and twinkling stars. Tapping the pick opens its day in the
 * journal.
 */
export function LookBackCard() {
  const journal = useJournal();
  const todos = useTodos();
  const focused = useIsFocused();
  const stillness = useReducedMotion();
  const { soft, strong } = useAccents()[PillarTint.home];

  // What decides the first pick and the first question. Made once, when the card first shows.
  const [seed] = useState(() => Math.random());
  const [turn, setTurn] = useState<Turn>({ key: null, seen: [], prompt: null });

  const loading = journal.loading || todos.loading;
  const pool = lookBackPool(journal.entries, todos.finished);
  // What is up now. If it has been removed meanwhile, the first pick stands in.
  const shown = pool.find((item) => item.key === turn.key) ?? firstPick(pool, seed);
  const prompt = turn.prompt ?? Math.floor(seed * PROMPTS.length);
  const shownKey = shown?.key ?? null;

  function another() {
    const next = nextTurn(pool, turn, shown, prompt);
    if (next) {
      setTurn(next);
    }
  }
  const moveOn = useEffectEvent(another);

  // The card moves on by itself only while Home is on screen, and never for someone who has
  // asked their phone for less motion. Every new pick (asked for or not) starts the wait afresh.
  const turning = focused && !stillness && !loading && pool.length > 1;
  useEffect(() => {
    if (!turning) {
      return;
    }
    const timer = setTimeout(moveOn, TURN_MS);
    return () => clearTimeout(timer);
  }, [turning, shownKey]);

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={styles.prompt}>
          <ThemedText type="heading" numberOfLines={2}>
            {PROMPTS[prompt]}
          </ThemedText>
        </View>
        {pool.length > 1 && !loading && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Show another"
            onPress={another}
            hitSlop={8}
            style={({ pressed }) => [styles.refresh, { backgroundColor: soft }, pressed && styles.refreshPressed]}>
            <AppIcon name="refresh" size={22} tint={strong} />
          </Pressable>
        )}
      </View>

      {loading ? (
        <ThemedText type="small" themeColor="textSecondary">
          Loading…
        </ThemedText>
      ) : shown ? (
        // A new pick fades in. (The key makes it a new view, so the fade runs again.)
        <Animated.View key={shown.key} entering={FadeIn.duration(FADE_MS)}>
          <Pick item={shown} moving={focused && !stillness} />
        </Animated.View>
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing to look back on yet. Once the journal has an entry, or you have finished a to-do together, one of them comes up
          here to give you ideas.
        </ThemedText>
      )}
    </Card>
  );
}

/** What the card says about a pick. */
type Telling = {
  /** Why it is here: "From your journal", "A to-do you finished". */
  label: string;
  title: string;
  /** The day, and a little more. */
  about: string;
  /** The pictures the box turns through: an entry's photos, as many as a day on the calendar shows. */
  photos: JournalPhotoRow[];
  /** Shown in place of a picture when there is no photo. */
  icon: AppIconName;
  tint: AccentName;
  favourite: boolean;
};

function tell(item: LookBack): Telling {
  if (item.kind === 'todo') {
    const place = item.todo.location.trim();
    return {
      label: 'A to-do you finished',
      title: item.todo.title,
      about: place === '' ? formatDay(item.date) : `${formatDay(item.date)}  ·  ${place}`,
      photos: [],
      icon: 'finished',
      tint: PillarTint.todos,
      favourite: false,
    };
  }

  const { row, photos, comments } = item.entry;
  const words = firstLine(row.body);
  // Beside the day, one more thing: the photos (they are the title when there are no words), or else the comments.
  const more =
    words !== '' && photos.length > 0
      ? countOf(photos.length, 'photo', 'photos')
      : comments.length > 0
        ? countOf(comments.length, 'comment', 'comments')
        : null;
  const photosAsTitle = photos.length === 1 ? 'A photo from that day' : `${photos.length} photos from that day`;

  return {
    // Short enough to fit a narrow phone beside the twinkles.
    label: isFavourite(row) ? 'A favourite' : 'From your journal',
    title: words !== '' ? words : photos.length > 0 ? photosAsTitle : (comments[0]?.body.trim() ?? ''),
    about: more ? `${formatDay(item.date)}  ·  ${more}` : formatDay(item.date),
    photos: photosInTurn([photos]),
    icon: words !== '' ? 'note' : 'comment',
    tint: PillarTint.journal,
    favourite: isFavourite(row),
  };
}

/**
 * The pick itself, as something to tap. With several photos its picture turns through them; a
 * favourite gets a candy ring and twinkles. `moving` is false while Home is not on screen, or
 * when the phone is set to reduce motion: then the picture stays and the twinkles stand still.
 */
function Pick({ item, moving }: { item: LookBack; moving: boolean }) {
  const theme = useTheme();
  const gradients = useGradients();
  const accents = useAccents();
  const { label, title, about, photos, icon, tint, favourite } = tell(item);

  // The same clock as the calendar, started afresh for every pick.
  const beat = useBeat(moving && photos.length > 1);
  const photo = photos.length > 0 ? photos[photoAtBeat(beat, photos.length)] : null;

  const inside = (
    <View style={[styles.pick, { backgroundColor: theme.backgroundInput }]}>
      {/* Why it is here. A favourite's line twinkles: a star, a heart and a star, out of step. */}
      <View style={styles.label}>
        {favourite && <Twinkle shape="star" size={14} delay={0} running={moving} />}
        <ThemedText type="label" themeColor={favourite ? 'accent' : 'textSecondary'} numberOfLines={1} style={styles.labelText}>
          {label}
        </ThemedText>
        {favourite && <Twinkle shape="heart" size={11} delay={TWINKLE_MS * 0.6} running={moving} />}
        {favourite && <Twinkle shape="star" size={12} delay={TWINKLE_MS * 1.2} running={moving} />}
        <AppIcon name="next" size={20} color="textSecondary" />
      </View>

      <View style={styles.body}>
        {photo ? (
          <PhotoImage photo={photo} crossfade={PHOTO_FADE_MS} style={styles.thumb} />
        ) : (
          <View style={[styles.thumb, styles.thumbIcon, { backgroundColor: accents[tint].soft }]}>
            <AppIcon name={icon} size={28} tint={accents[tint].strong} />
          </View>
        )}
        <View style={styles.bodyText}>
          <ThemedText type="smallBold" numberOfLines={2}>
            {title}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {about}
          </ThemedText>
        </View>
      </View>
    </View>
  );

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${title}. ${about}. Open that day in the journal`}
      onPress={() => router.push({ pathname: '/day/[date]', params: { date: item.date } })}
      style={({ pressed }) => pressed && styles.pressed}>
      {favourite ? (
        <LinearGradient colors={gradients.favourite} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.ring}>
          {inside}
        </LinearGradient>
      ) : (
        // The same edge as a favourite's ring, in the box's own colour, so every pick is the same size.
        <View style={[styles.ring, { backgroundColor: theme.backgroundInput }]}>{inside}</View>
      )}
    </Pressable>
  );
}

type TwinkleProps = {
  shape: 'star' | 'heart';
  size: number;
  /** How long it waits before its first twinkle, so several are out of step. */
  delay: number;
  /** Still, at full brightness, when false. */
  running: boolean;
};

/** A little star or heart that glows and dims, over and over. */
function Twinkle({ shape, size, delay, running }: TwinkleProps) {
  const theme = useTheme();
  const glow = useSharedValue(1);

  useEffect(() => {
    if (!running) {
      glow.set(1);
      return;
    }
    glow.set(0.3);
    glow.set(withDelay(delay, withRepeat(withTiming(1, { duration: TWINKLE_MS, easing: Easing.inOut(Easing.quad) }), -1, true)));
    return () => cancelAnimation(glow);
  }, [running, delay, glow]);

  const glowStyle = useAnimatedStyle(() => ({
    opacity: glow.get(),
    transform: [{ scale: 0.7 + 0.3 * glow.get() }],
  }));

  return (
    <Animated.View style={glowStyle}>
      {shape === 'star' ? <SolidStar size={size} colour={theme.accent} /> : <SolidHeart size={size} colour={theme.accent} />}
    </Animated.View>
  );
}

const THUMB = 64;

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  // Room for two lines, whichever question is up: the card keeps its height from one to the
  // next, so the rest of Home does not jump.
  prompt: {
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
  },
  refresh: {
    width: 44,
    height: 44,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshPressed: {
    opacity: 0.7,
    transform: [{ scale: 0.94 }],
  },
  // The edge around a pick: a favourite's candy ring.
  ring: {
    padding: 3,
    borderRadius: Radius.medium + 3,
  },
  pick: {
    gap: Spacing.two,
    paddingVertical: Spacing.two + Spacing.one,
    paddingHorizontal: Spacing.two + Spacing.one,
    borderRadius: Radius.medium,
  },
  body: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + Spacing.one,
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: Radius.small,
  },
  thumbIcon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyText: {
    flex: 1,
    gap: 2,
    // Room for two lines of title and the day, whatever the pick, for the same reason.
    minHeight: THUMB + Spacing.one,
    justifyContent: 'center',
  },
  label: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + Spacing.half,
  },
  labelText: {
    flex: 1,
  },
  pressed: {
    opacity: 0.8,
  },
});
