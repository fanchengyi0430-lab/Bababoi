import { useEffect, useState } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { clamp, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui/icon-button';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { StoredPhoto } from '@/features/journal/photo-image';
import { savePhotoToPhone } from '@/features/journal/save-photo';
import { confirmThen } from '@/lib/confirm';
import { formatStamp } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';
import { usePeople } from '@/lib/people';

/** What the viewer needs to know about a photo. A journal photo has all of it. */
export type ViewerPhoto = {
  id: string;
  /** Where the file is in the storage bucket. */
  storage_path: string;
  width: number | null;
  height: number | null;
  /** When the photo was taken, if that is known. */
  taken_at: string | null;
  created_by: string | null;
  created_at: string;
};

type PhotoViewerProps<Photo extends ViewerPhoto> = {
  /** The photos to swipe through, in the order they are shown. */
  photos: Photo[];
  /** The photo to show large, or null when the viewer is closed. */
  photoId: string | null;
  /** Called with another photo's id to move to it, or null to close. */
  onChange: (photoId: string | null) => void;
  /** Where a photo's picture loads from, or null while that is still being found out. */
  linkOf: (photo: Photo) => string | null;
  /** Removes a photo for good. Left out where photos are not removed one by one. */
  onRemove?: (photo: Photo) => Promise<void>;
  /** Whether the person using this phone may remove a given photo. */
  canRemove?: (photo: Photo) => boolean;
};

/**
 * One photo shown large, over the page. Swipe sideways for the other photos, pinch with two
 * fingers (or double-tap) to zoom in and out, and drag a zoomed photo around. The buttons at
 * the top save the photo to this phone, remove it (where that is allowed), and close.
 */
export function PhotoViewer<Photo extends ViewerPhoto>({ photos, photoId, onChange, ...rest }: PhotoViewerProps<Photo>) {
  const index = photos.findIndex((photo) => photo.id === photoId);
  const close = () => onChange(null);

  return (
    <Modal visible={index >= 0} transparent animationType="fade" onRequestClose={close}>
      {/* A window of its own needs its own root for touch gestures to be noticed (Android). */}
      <GestureHandlerRootView style={styles.backdrop}>
        <SafeAreaView style={styles.fill}>
          {index >= 0 && <Viewer photos={photos} index={index} onChange={onChange} {...rest} />}
        </SafeAreaView>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** The gap between two photos while swiping from one to the next. */
const PAGE_GAP = 24;
const MAX_ZOOM = 4;
const DOUBLE_TAP_ZOOM = 2.5;
/** From this scale up the photo counts as zoomed in: dragging then moves it instead of swiping. */
const ZOOMED = 1.02;
const SLIDE = { duration: 220 };

type ViewerProps<Photo extends ViewerPhoto> = Omit<PhotoViewerProps<Photo>, 'photoId'> & {
  /** Which of the photos is showing. */
  index: number;
};

function Viewer<Photo extends ViewerPhoto>({ photos, index, onChange, linkOf, onRemove, canRemove }: ViewerProps<Photo>) {
  const { nameOf } = usePeople();
  const photo = photos[index];
  const count = photos.length;

  // The room the photo has, measured once it is on screen.
  const [stage, setStage] = useState({ width: 0, height: 0 });
  // What happened to the last "save" or "remove": a plain sentence, or nothing.
  const [note, setNote] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  // Which photo is in the middle, counted in photos: 1.5 is halfway from the second to the third.
  const position = useSharedValue(index);
  // The zoom and shift of the photo in the middle.
  const scale = useSharedValue(1);
  const shiftX = useSharedValue(0);
  const shiftY = useSharedValue(0);
  // Where things stood when the current gesture began.
  const startPosition = useSharedValue(index);
  const startScale = useSharedValue(1);
  const startShiftX = useSharedValue(0);
  const startShiftY = useSharedValue(0);
  const startFocalX = useSharedValue(0);
  const startFocalY = useSharedValue(0);

  // The photo shown changed from outside a swipe (one was removed, or the list changed): jump there.
  useEffect(() => {
    if (Math.round(position.get()) !== index) {
      position.set(index);
      scale.set(1);
      shiftX.set(0);
      shiftY.set(0);
    }
  }, [index, position, scale, shiftX, shiftY]);

  const pageWidth = stage.width + PAGE_GAP;
  const stageWidth = stage.width;
  const stageHeight = stage.height;
  // Each photo's shape (width over height), to know how far a zoomed photo can be dragged.
  const shapes = photos.map((item) => (item.width && item.height ? item.width / item.height : 0));

  /** A swipe has landed on a photo: tell the page which one is showing now. */
  function settle(target: number) {
    const landed = photos[target];
    if (landed && landed.id !== photo.id) {
      setNote(null);
      onChange(landed.id);
    }
  }

  /** How far the middle photo can be shifted each way at a given zoom before its edge shows. */
  function limits(zoom: number) {
    'worklet';
    const shape = shapes[Math.round(position.get())] || stageWidth / Math.max(stageHeight, 1);
    const shownWidth = Math.min(stageWidth, stageHeight * shape);
    const shownHeight = shownWidth / shape;
    return {
      x: Math.max(0, (shownWidth * zoom - stageWidth) / 2),
      y: Math.max(0, (shownHeight * zoom - stageHeight) / 2),
    };
  }

  /** After a pinch: ease back to a sensible zoom, with the photo's edges inside the frame. */
  function settleZoom() {
    'worklet';
    const zoom = clamp(scale.get(), 1, MAX_ZOOM);
    const limit = limits(zoom);
    scale.set(withTiming(zoom, SLIDE));
    shiftX.set(withTiming(clamp(shiftX.get(), -limit.x, limit.x), SLIDE));
    shiftY.set(withTiming(clamp(shiftY.get(), -limit.y, limit.y), SLIDE));
  }

  /** Slides to another photo, then tells the page. */
  function slideTo(target: number) {
    'worklet';
    position.set(
      withTiming(target, SLIDE, (finished) => {
        'worklet';
        if (finished) {
          scale.set(1);
          shiftX.set(0);
          shiftY.set(0);
          scheduleOnRN(settle, target);
        }
      }),
    );
  }

  // One finger: swipe to the next photo, or drag a zoomed photo around.
  const pan = usePanGesture({
    maxPointers: 1,
    minDistance: 10,
    onActivate: () => {
      'worklet';
      startPosition.set(position.get());
      startShiftX.set(shiftX.get());
      startShiftY.set(shiftY.get());
    },
    onUpdate: (event) => {
      'worklet';
      if (scale.get() > ZOOMED) {
        const limit = limits(scale.get());
        shiftX.set(clamp(startShiftX.get() + event.translationX, -limit.x, limit.x));
        shiftY.set(clamp(startShiftY.get() + event.translationY, -limit.y, limit.y));
        return;
      }
      if (pageWidth <= PAGE_GAP) {
        return;
      }
      let next = startPosition.get() - event.translationX / pageWidth;
      // Past the first or the last photo it drags heavily, to show there is nothing there.
      if (next < 0) {
        next = next / 3;
      } else if (next > count - 1) {
        next = count - 1 + (next - (count - 1)) / 3;
      }
      position.set(next);
    },
    onDeactivate: (event) => {
      'worklet';
      if (scale.get() > ZOOMED) {
        return;
      }
      const from = Math.round(startPosition.get());
      const moved = position.get() - from;
      let target = from;
      if (!event.canceled) {
        // Far enough, or a quick flick, goes to the next photo; anything less springs back.
        if (moved > 0.25 || (moved > 0.03 && event.velocityX < -600)) {
          target = from + 1;
        } else if (moved < -0.25 || (moved < -0.03 && event.velocityX > 600)) {
          target = from - 1;
        }
      }
      slideTo(clamp(target, 0, count - 1));
    },
  });

  // Two fingers: zoom, keeping the spot between the fingers under them.
  const pinch = usePinchGesture({
    onActivate: (event) => {
      'worklet';
      startScale.set(scale.get());
      startShiftX.set(shiftX.get());
      startShiftY.set(shiftY.get());
      startFocalX.set(event.focalX - stageWidth / 2);
      startFocalY.set(event.focalY - stageHeight / 2);
    },
    onUpdate: (event) => {
      'worklet';
      const zoom = clamp(startScale.get() * event.scale, 0.6, MAX_ZOOM * 1.25);
      const ratio = zoom / startScale.get();
      scale.set(zoom);
      shiftX.set(event.focalX - stageWidth / 2 - (startFocalX.get() - startShiftX.get()) * ratio);
      shiftY.set(event.focalY - stageHeight / 2 - (startFocalY.get() - startShiftY.get()) * ratio);
    },
    onDeactivate: () => {
      'worklet';
      settleZoom();
    },
  });

  // Double-tap: zoom in on the spot tapped, or back out.
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: (event) => {
      'worklet';
      if (scale.get() > ZOOMED) {
        scale.set(withTiming(1, SLIDE));
        shiftX.set(withTiming(0, SLIDE));
        shiftY.set(withTiming(0, SLIDE));
        return;
      }
      const limit = limits(DOUBLE_TAP_ZOOM);
      const tapX = event.x - stageWidth / 2;
      const tapY = event.y - stageHeight / 2;
      scale.set(withTiming(DOUBLE_TAP_ZOOM, SLIDE));
      shiftX.set(withTiming(clamp(-tapX * (DOUBLE_TAP_ZOOM - 1), -limit.x, limit.x), SLIDE));
      shiftY.set(withTiming(clamp(-tapY * (DOUBLE_TAP_ZOOM - 1), -limit.y, limit.y), SLIDE));
    },
  });

  const gesture = useSimultaneousGestures(pinch, pan, doubleTap);

  async function save() {
    const link = linkOf(photo);
    if (saving) {
      return;
    }
    if (!link) {
      setNote({ tone: 'bad', text: 'This photo is still loading. Try again in a moment.' });
      return;
    }
    setNote(null);
    setSaving(true);
    try {
      await savePhotoToPhone(link, `bababoi-${photo.id}`);
      setNote({ tone: 'good', text: Platform.OS === 'web' ? 'Downloaded.' : 'Saved to this phone’s photos.' });
    } catch (error) {
      setNote({ tone: 'bad', text: friendlyError(error) });
    } finally {
      setSaving(false);
    }
  }

  function remove() {
    if (!onRemove) {
      return;
    }
    confirmThen('Remove this photo?', 'It will be removed for both of you, and it cannot be brought back.', 'Remove', () => {
      setNote(null);
      // Show the next photo (or the one before, or close).
      onChange((photos[index + 1] ?? photos[index - 1])?.id ?? null);
      onRemove(photo).catch((error) => setNote({ tone: 'bad', text: friendlyError(error) }));
    });
  }

  const addedBy = nameOf(photo.created_by);

  return (
    <View style={styles.column}>
      <View style={styles.top}>
        <ThemedText type="smallBold" style={[styles.onDark, styles.count]}>
          {count > 1 ? `${index + 1} of ${count}` : ''}
        </ThemedText>
        <IconButton icon="save" label="Save this photo to your phone" variant="soft" size={40} onPress={save} loading={saving} />
        {onRemove && (canRemove?.(photo) ?? true) && (
          <IconButton icon="bin" label="Remove this photo" variant="soft" size={40} onPress={remove} />
        )}
        <IconButton icon="close" label="Close" variant="soft" size={40} onPress={() => onChange(null)} />
      </View>

      <GestureDetector gesture={gesture}>
        <Animated.View
          style={styles.stage}
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            if (width !== stage.width || height !== stage.height) {
              setStage({ width, height });
            }
          }}>
          {stage.width > 0 &&
            photos.map((item, place) =>
              // Only the photo showing and its neighbours are kept ready.
              Math.abs(place - index) <= 1 ? (
                <Page
                  key={item.id}
                  link={linkOf(item)}
                  path={item.storage_path}
                  place={place}
                  pageWidth={pageWidth}
                  position={position}
                  scale={scale}
                  shiftX={shiftX}
                  shiftY={shiftY}
                />
              ) : null,
            )}
        </Animated.View>
      </GestureDetector>

      {/* A browser has no swipe to speak of, so it keeps arrows. */}
      {Platform.OS === 'web' && count > 1 && (
        <View style={styles.arrows}>
          <IconButton
            icon="previous"
            label="Previous photo"
            variant="soft"
            size={40}
            disabled={index === 0}
            onPress={() => slideTo(index - 1)}
          />
          <IconButton
            icon="next"
            label="Next photo"
            variant="soft"
            size={40}
            disabled={index === count - 1}
            onPress={() => slideTo(index + 1)}
          />
        </View>
      )}

      <View style={styles.bottom}>
        <ThemedText type="small" style={styles.onDark}>
          {addedBy ? `Added by ${addedBy}  ·  ` : 'Added  ·  '}
          {formatStamp(photo.created_at)}
          {photo.taken_at ? `\nTaken  ·  ${formatStamp(photo.taken_at)}` : ''}
        </ThemedText>
        {note ? (
          <ThemedText type="smallBold" style={note.tone === 'good' ? styles.good : styles.bad} accessibilityLiveRegion="polite">
            {note.text}
          </ThemedText>
        ) : (
          Platform.OS !== 'web' && (
            <ThemedText type="small" style={styles.hint}>
              {count > 1 ? 'Swipe for the next photo. Pinch or double-tap to zoom.' : 'Pinch or double-tap to zoom.'}
            </ThemedText>
          )
        )}
      </View>
    </View>
  );
}

type PageProps = {
  link: string | null;
  path: string;
  /** Its place among the photos, from 0. */
  place: number;
  pageWidth: number;
  position: SharedValue<number>;
  scale: SharedValue<number>;
  shiftX: SharedValue<number>;
  shiftY: SharedValue<number>;
};

/** One photo in the row being swiped through. Only the one in the middle is zoomed and shifted. */
function Page({ link, path, place, pageWidth, position, scale, shiftX, shiftY }: PageProps) {
  const style = useAnimatedStyle(() => {
    const inMiddle = Math.round(position.get()) === place;
    return {
      transform: [
        { translateX: (place - position.get()) * pageWidth + (inMiddle ? shiftX.get() : 0) },
        { translateY: inMiddle ? shiftY.get() : 0 },
        { scale: inMiddle ? scale.get() : 1 },
      ],
    };
  });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <StoredPhoto link={link} path={path} fit="contain" full style={styles.fill} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(24, 8, 16, 0.96)',
  },
  fill: {
    flex: 1,
  },
  column: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingVertical: Spacing.three,
    gap: Spacing.three,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  count: {
    flex: 1,
  },
  onDark: {
    color: '#FFFFFF',
  },
  // The photo takes all the room the bars leave. Photos beside it are cut off at its edges.
  stage: {
    flex: 1,
    minHeight: 120,
    overflow: 'hidden',
  },
  arrows: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: Spacing.three,
  },
  bottom: {
    gap: Spacing.one,
    paddingHorizontal: Spacing.three,
    minHeight: 64,
  },
  hint: {
    color: 'rgba(255, 255, 255, 0.6)',
  },
  good: {
    color: '#B9F3D0',
  },
  bad: {
    color: '#FFC2B3',
  },
});
