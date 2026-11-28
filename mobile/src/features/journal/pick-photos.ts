/**
 * Choosing photos from the phone and making them ready to upload.
 *
 * A photo straight from a phone camera is several megabytes. Each picked photo is shrunk to fit
 * a 1600-pixel box and saved as a JPEG (a few hundred kilobytes), which is plenty for a phone
 * screen and keeps uploads quick.
 */

import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { PHOTOS_AT_ONCE, type PreparedPhoto } from '@/features/journal/journal';

/** The longest side of an uploaded photo, in pixels. */
const LONG_SIDE = 1600;
/** JPEG quality from 0 to 1. */
const QUALITY = 0.8;

/**
 * Opens the phone's photo picker and returns the chosen photos, ready to upload.
 * Returns an empty list if the picker was closed without choosing.
 *
 * @param limit  the most photos that can be chosen in one go
 */
export async function pickPhotos(limit = PHOTOS_AT_ONCE): Promise<PreparedPhoto[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
    orderedSelection: limit > 1,
    // Leave the photo as it is here: it is shrunk once, below.
    quality: 1,
    exif: true,
  });
  if (result.canceled) {
    return [];
  }

  const prepared: PreparedPhoto[] = [];
  // One at a time, so several large photos are never held in memory together.
  for (const asset of result.assets.slice(0, limit)) {
    prepared.push(await prepare(asset));
  }
  return prepared;
}

async function prepare(asset: ImagePicker.ImagePickerAsset): Promise<PreparedPhoto> {
  const image = await ImageManipulator.manipulate(asset.uri, { maxWidth: LONG_SIDE, maxHeight: LONG_SIDE }).renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: QUALITY });
  return { uri: saved.uri, width: saved.width, height: saved.height, takenAt: takenAtOf(asset.exif) };
}

/**
 * When the photo says it was taken. Cameras write this as "2026:11:28 15:04:05", in the time of
 * the place it was taken; it is read as this phone's own time. Null if it is missing or odd.
 */
function takenAtOf(exif: Record<string, unknown> | null | undefined): string | null {
  const written = exif?.DateTimeOriginal ?? exif?.DateTimeDigitized ?? exif?.DateTime;
  if (typeof written !== 'string') {
    return null;
  }
  const parts = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(written);
  if (!parts) {
    return null;
  }
  const [year, month, day, hour, minute, second] = parts.slice(1).map((part) => Number(part ?? 0));
  const date = new Date(year, month - 1, day, hour, minute, second || 0);
  return Number.isNaN(date.getTime()) || year < 1990 ? null : date.toISOString();
}
