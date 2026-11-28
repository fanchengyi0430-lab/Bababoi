import { type PropsWithChildren } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Sticker } from '@/components/ui/sticker';
import { PhotoImage } from '@/features/journal/photo-image';
import { type StickerArt } from '@/features/stickers/sticker-mix';
import { useColorScheme } from '@/hooks/use-color-scheme';

/** How much of its box a round sticker fills. (The drawings leave about this much room around themselves too.) */
const ROUND_FILLS = 0.84;

/**
 * A round white sticker with something on it: the die-cut edge and soft shadow of the app's
 * drawings, for the things that are not drawings (an emoji, a photo).
 */
function RoundSticker({ size, children }: PropsWithChildren<{ size: number }>) {
  const dark = useColorScheme() === 'dark';
  const across = Math.round(size * ROUND_FILLS);
  const round = { width: across, height: across, borderRadius: across / 2 };

  return (
    <View style={[styles.box, { width: size, height: size }]}>
      {/* The shadow: the same shape, a touch lower, as on the drawings. */}
      <View
        style={[styles.shadow, round, { backgroundColor: dark ? '#150A11' : '#F2AFC8', transform: [{ translateY: Math.max(1, size * 0.03) }] }]}
      />
      <View style={[styles.face, round]}>{children}</View>
    </View>
  );
}

/** One thing that falls, drawn at a size: a drawing, an emoji sticker, or a round photo cut-out. */
export function StickerArtView({ art, size }: { art: StickerArt; size: number }) {
  if (art.kind === 'drawn') {
    return <Sticker name={art.name} size={size} />;
  }

  const across = Math.round(size * ROUND_FILLS);

  if (art.kind === 'photo') {
    // The white edge around the photo.
    const inner = across - Math.max(4, Math.round(across * 0.16));
    return (
      <RoundSticker size={size}>
        <PhotoImage photo={art.photo} style={{ width: inner, height: inner, borderRadius: inner / 2 }} />
      </RoundSticker>
    );
  }

  const glyph = across * 0.58;
  return (
    <RoundSticker size={size}>
      {/* The phone's text-size setting must not blow the emoji out of its sticker. */}
      <Text allowFontScaling={false} style={[styles.emoji, { fontSize: glyph, lineHeight: glyph * 1.3 }]}>
        {art.char}
      </Text>
    </RoundSticker>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  shadow: {
    position: 'absolute',
  },
  face: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  emoji: {
    textAlign: 'center',
    includeFontPadding: false,
    // For the few emoji a phone draws as plain symbols.
    color: '#4A2B3A',
  },
});
