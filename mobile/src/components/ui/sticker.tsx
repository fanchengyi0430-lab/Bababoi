import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import { useColorScheme } from '@/hooks/use-color-scheme';

/**
 * Bababoi's little stickers: the things that drift down behind every screen.
 *
 * Each sticker is a short list of simple shapes on a 64 x 64 drawing. It is painted three times,
 * back to front: a soft shadow, a white die-cut edge (the outer shapes, fattened), then the
 * colours. To add a sticker, add an entry to STICKERS; it then appears in `StickerName`.
 */

const INK = '#4A2B3A';
const WHITE = '#FFFFFF';
const CREAM = '#FFF6E8';

/** How far the white edge sticks out around a sticker, in drawing units. */
const EDGE = 5;

type Paint = {
  fill?: string;
  /** An inner detail (eyes, labels, sprinkles): painted in colour only, not part of the white edge. */
  detail?: boolean;
};

type Shape =
  | (Paint & { el: 'circle'; cx: number; cy: number; r: number })
  | (Paint & { el: 'ellipse'; cx: number; cy: number; rx: number; ry: number; rotate?: number })
  | (Paint & { el: 'rect'; x: number; y: number; w: number; h: number; r?: number })
  | (Paint & { el: 'path'; d: string; stroke?: string; strokeWidth?: number; dash?: string });

const STICKERS = {
  dog: [
    { el: 'ellipse', cx: 15, cy: 30, rx: 7.5, ry: 13, rotate: 18, fill: '#B07A52' },
    { el: 'ellipse', cx: 49, cy: 30, rx: 7.5, ry: 13, rotate: -18, fill: '#B07A52' },
    { el: 'circle', cx: 32, cy: 32, r: 19, fill: '#F4D6AC' },
    { el: 'ellipse', cx: 41, cy: 27, rx: 7, ry: 8, fill: '#E3B988', detail: true },
    { el: 'circle', cx: 20, cy: 38, r: 3.2, fill: '#FFB3C7', detail: true },
    { el: 'circle', cx: 44, cy: 38, r: 3.2, fill: '#FFB3C7', detail: true },
    { el: 'ellipse', cx: 32, cy: 40, rx: 9.5, ry: 7.5, fill: CREAM, detail: true },
    { el: 'ellipse', cx: 32, cy: 45.6, rx: 2.6, ry: 3.2, fill: '#FF8FB3', detail: true },
    { el: 'path', d: 'M32 38v3.5M32 41.5q-3 2.6-5.6.6M32 41.5q3 2.6 5.6.6', stroke: INK, strokeWidth: 1.6, detail: true },
    { el: 'ellipse', cx: 32, cy: 36.6, rx: 3.4, ry: 2.5, fill: INK, detail: true },
    { el: 'circle', cx: 24.5, cy: 29.5, r: 2.3, fill: INK, detail: true },
    { el: 'circle', cx: 39.5, cy: 29.5, r: 2.3, fill: INK, detail: true },
  ],
  broccoli: [
    { el: 'rect', x: 26, y: 33, w: 12, h: 24, r: 5, fill: '#B5DC7E' },
    { el: 'circle', cx: 19, cy: 29, r: 10, fill: '#55A845' },
    { el: 'circle', cx: 45, cy: 29, r: 10, fill: '#55A845' },
    { el: 'circle', cx: 32, cy: 20, r: 12.5, fill: '#62B74F' },
    { el: 'circle', cx: 26, cy: 33, r: 7.5, fill: '#62B74F' },
    { el: 'circle', cx: 38, cy: 33, r: 7.5, fill: '#62B74F' },
    { el: 'circle', cx: 28, cy: 16, r: 3, fill: '#8FD36A', detail: true },
    { el: 'circle', cx: 41, cy: 25, r: 2.4, fill: '#8FD36A', detail: true },
    { el: 'circle', cx: 17, cy: 26, r: 2.4, fill: '#8FD36A', detail: true },
    { el: 'circle', cx: 29.3, cy: 46, r: 1.4, fill: INK, detail: true },
    { el: 'circle', cx: 34.7, cy: 46, r: 1.4, fill: INK, detail: true },
    { el: 'path', d: 'M30 49.2q2 1.8 4 0', stroke: INK, strokeWidth: 1.4, detail: true },
  ],
  iceCream: [
    { el: 'path', d: 'M22 34h20L32 56z', fill: '#F1B46A', stroke: '#F1B46A', strokeWidth: 3 },
    { el: 'path', d: 'M25.5 38.5l10 8M38.5 38.5l-10 8', stroke: '#D9964A', strokeWidth: 1.4, detail: true },
    { el: 'circle', cx: 32, cy: 24, r: 13, fill: '#BDEEDB' },
    { el: 'circle', cx: 23, cy: 33, r: 5, fill: '#BDEEDB' },
    { el: 'circle', cx: 32, cy: 35, r: 5, fill: '#BDEEDB' },
    { el: 'circle', cx: 41, cy: 33, r: 5, fill: '#BDEEDB' },
    { el: 'circle', cx: 32, cy: 9.5, r: 4.2, fill: '#FF5C7A' },
    { el: 'circle', cx: 30.6, cy: 8.2, r: 1.2, fill: '#FFC2CD', detail: true },
    { el: 'path', d: 'M24 21l2-2.4M40 26l-1 2.4', stroke: '#FF8FB3', strokeWidth: 1.8, detail: true },
    { el: 'path', d: 'M37 18l2.4 1.6M25.5 28l1.6 2', stroke: '#FFC93C', strokeWidth: 1.8, detail: true },
    { el: 'path', d: 'M32 26.5l2.6-1', stroke: '#6FA8FF', strokeWidth: 1.8, detail: true },
  ],
  // A tub of protein powder: blue tub, darker lid, and a dumbbell on the label.
  protein: [
    { el: 'rect', x: 17, y: 20, w: 30, h: 37, r: 7, fill: '#9CC6FF' },
    { el: 'rect', x: 14.5, y: 10, w: 35, h: 12, r: 4.5, fill: '#5E7FE0' },
    { el: 'path', d: 'M21 14v4.5M26.5 14v4.5M32 14v4.5M37.5 14v4.5M43 14v4.5', stroke: '#8FA8F2', strokeWidth: 1.6, detail: true },
    { el: 'rect', x: 21, y: 29, w: 22, h: 20, r: 5, fill: WHITE, detail: true },
    // The dumbbell: a bar, and on each side a big plate with a small one outside it.
    { el: 'rect', x: 27, y: 37.6, w: 10, h: 2.8, r: 1.4, fill: '#FF7FAC', detail: true },
    { el: 'rect', x: 25.6, y: 33, w: 3.6, h: 12, r: 1.6, fill: '#FF7FAC', detail: true },
    { el: 'rect', x: 34.8, y: 33, w: 3.6, h: 12, r: 1.6, fill: '#FF7FAC', detail: true },
    { el: 'rect', x: 22.6, y: 35.6, w: 2.4, h: 6.8, r: 1.2, fill: '#FF5C93', detail: true },
    { el: 'rect', x: 39, y: 35.6, w: 2.4, h: 6.8, r: 1.2, fill: '#FF5C93', detail: true },
  ],
  // Hiking: two peaks, a snowy cap, the sun, and a dotted trail up the near one.
  hiking: [
    { el: 'circle', cx: 47, cy: 17, r: 7, fill: '#FFD25E' },
    { el: 'path', d: 'M30 53L45 27l13 26z', fill: '#A8DCC3', stroke: '#A8DCC3', strokeWidth: 3 },
    { el: 'path', d: 'M7 53L25 17l18 36z', fill: '#6DB891', stroke: '#6DB891', strokeWidth: 3 },
    { el: 'path', d: 'M25 17l6.5 13-3.6-2.4L25 31.5l-2.9-3.9-3.6 2.4z', fill: WHITE, stroke: WHITE, strokeWidth: 1.5, detail: true },
    { el: 'path', d: 'M24 51q-6-6 1-10q5-3 0-7', stroke: CREAM, strokeWidth: 1.8, dash: '0.1 3.6', detail: true },
  ],
  steak: [
    { el: 'path', d: 'M12 31C10 19 22 10 35 11.5S57 23 53 36C50 46 40 54.5 28 53C17.5 51.5 13.5 41 12 31z', fill: '#B9483A' },
    { el: 'path', d: 'M17.5 31C16 22 25 15.5 35 16.5S51.5 25.5 48.5 35.5C46 43 38.5 49.5 29 48.5C21 47.5 18.6 39 17.5 31z', fill: '#F58A7C', detail: true },
    { el: 'circle', cx: 27, cy: 27.5, r: 5, fill: CREAM, detail: true },
    { el: 'circle', cx: 27, cy: 27.5, r: 2.2, fill: '#F0CFA0', detail: true },
    { el: 'path', d: 'M36 24q5 2 7 7M27 39q5 3.5 11 1', stroke: '#FFD3CB', strokeWidth: 2, detail: true },
  ],
  // A card-game card: white border, sunny face, tilted white oval, and a big 1.
  card: [
    { el: 'rect', x: 17, y: 8, w: 30, h: 48, r: 6.5, fill: WHITE },
    { el: 'rect', x: 20, y: 11, w: 24, h: 42, r: 4.5, fill: '#FFC93C', detail: true },
    { el: 'ellipse', cx: 32, cy: 32, rx: 8.5, ry: 15.5, rotate: 28, fill: WHITE, detail: true },
    { el: 'path', d: 'M29.5 28.5l3.8-3.3V39.5', stroke: '#E38B00', strokeWidth: 3.6, detail: true },
    { el: 'path', d: 'M23.4 15.8l1.6-1.4v5', stroke: WHITE, strokeWidth: 1.5, detail: true },
    { el: 'path', d: 'M40.6 48.2l-1.6 1.4v-5', stroke: WHITE, strokeWidth: 1.5, detail: true },
  ],
} as const satisfies Record<string, readonly Shape[]>;

export type StickerName = keyof typeof STICKERS;

export const STICKER_NAMES = Object.keys(STICKERS) as StickerName[];

/**
 * Paints one shape. With `flat` set, the shape is painted in that single colour and fattened
 * by the edge width: that is how the shadow and the white edge are made.
 */
function paintShape(shape: Shape, key: number, flat?: string) {
  const ownStroke = shape.el === 'path' ? shape.stroke : undefined;
  const ownStrokeWidth = shape.el === 'path' ? (shape.strokeWidth ?? 0) : 0;

  const paint = flat
    ? { fill: shape.fill ? flat : 'none', stroke: flat, strokeWidth: ownStrokeWidth + EDGE }
    : { fill: shape.fill ?? 'none', stroke: ownStroke, strokeWidth: ownStroke ? ownStrokeWidth : undefined };
  const rounded = { strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

  switch (shape.el) {
    case 'circle':
      return <Circle key={key} cx={shape.cx} cy={shape.cy} r={shape.r} {...paint} {...rounded} />;
    case 'ellipse':
      return (
        <Ellipse
          key={key}
          cx={shape.cx}
          cy={shape.cy}
          rx={shape.rx}
          ry={shape.ry}
          transform={shape.rotate ? `rotate(${shape.rotate} ${shape.cx} ${shape.cy})` : undefined}
          {...paint}
          {...rounded}
        />
      );
    case 'rect':
      return (
        <Rect
          key={key}
          x={shape.x}
          y={shape.y}
          width={shape.w}
          height={shape.h}
          rx={shape.r}
          ry={shape.r}
          {...paint}
          {...rounded}
        />
      );
    case 'path':
      return <Path key={key} d={shape.d} strokeDasharray={flat ? undefined : shape.dash} {...paint} {...rounded} />;
  }
}

type StickerProps = {
  name: StickerName;
  /** Width and height in pixels. */
  size?: number;
};

export function Sticker({ name, size = 36 }: StickerProps) {
  const dark = useColorScheme() === 'dark';
  const shapes: readonly Shape[] = STICKERS[name];
  const outer = shapes.filter((shape) => !shape.detail);

  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <G transform="translate(0 1.6)">{outer.map((shape, index) => paintShape(shape, index, dark ? '#150A11' : '#F2AFC8'))}</G>
      <G>{outer.map((shape, index) => paintShape(shape, index, WHITE))}</G>
      <G>{shapes.map((shape, index) => paintShape(shape, index))}</G>
    </Svg>
  );
}
