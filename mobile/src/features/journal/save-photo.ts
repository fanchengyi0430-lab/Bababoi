import { File, Paths } from 'expo-file-system';
import { Asset, requestPermissionsAsync } from 'expo-media-library';

/**
 * Saves a photo to this phone's own photo gallery: downloads the file, hands it to the
 * gallery, then clears the downloaded copy away. Throws a plain sentence if it cannot.
 *
 * @param link  where the photo loads from
 * @param name  a file name for it, without an ending
 */
export async function savePhotoToPhone(link: string, name: string): Promise<void> {
  if (!/^https?:/.test(link)) {
    throw new Error('This is only a sample picture. Saving works with your own photos, once you are signed in.');
  }

  try {
    // Only "add a photo" is asked for, never "see your photos".
    const permission = await requestPermissionsAsync(true);
    if (!permission.granted) {
      throw new Error('Bababoi is not allowed to save photos on this phone. You can allow it in the phone’s settings.');
    }

    const file = await File.downloadFileAsync(link, new File(Paths.cache, `${name}.jpg`), { idempotent: true });
    try {
      await Asset.create(file.uri);
    } finally {
      try {
        file.delete();
      } catch {
        // A leftover copy in the cache does no harm; the phone clears that folder itself.
      }
    }
  } catch (error) {
    // The Expo Go test app is not allowed everything an installed app is.
    if (error instanceof Error && /expo go/i.test(error.message)) {
      throw new Error('Saving to the gallery does not work inside the Expo Go test app on this phone. It will in the installed app.');
    }
    throw error;
  }
}
