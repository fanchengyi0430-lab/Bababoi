import { Image, type ImageContentFit, type ImageStyle } from 'expo-image';
import { type StyleProp } from 'react-native';

import { PillarTint, type AccentName } from '@/constants/theme';
import { type JournalPhotoRow } from '@/features/journal/journal';
import { useJournal } from '@/features/journal/journal-provider';
import { useAccents } from '@/hooks/use-theme';

type StoredPhotoProps = {
  /** Where the picture loads from, or null while that is still being found out. */
  link: string | null;
  /** Where the file is in the storage bucket: the name it is remembered under on this phone. */
  path: string;
  /** cover: fill the box, cropping the edges. contain: show the whole photo inside the box. */
  fit?: ImageContentFit;
  /** Keep every pixel of the picture ready, for zooming in. Small squares do not need it. */
  full?: boolean;
  /** The colour of the block shown until the picture has loaded. */
  tint?: AccentName;
  /**
   * For a box whose photo changes by itself (a day on the calendar): fade from one photo to
   * the next over this many milliseconds, keeping the old one up until the new one has loaded.
   */
  crossfade?: number;
  style?: StyleProp<ImageStyle>;
};

/**
 * One photo from the couple's private storage. Until its picture has loaded, the box shows a
 * soft block of colour. A photo that has been downloaded once is kept on the phone, so it shows
 * at once next time.
 */
export function StoredPhoto({ link, path, fit = 'cover', full = false, tint = PillarTint.journal, crossfade, style }: StoredPhotoProps) {
  const { soft } = useAccents()[tint];

  // The link to a stored photo changes every day, but the photo does not: remembering it under
  // its storage path means it is not downloaded again each time the link is renewed.
  const stored = link !== null && /^https?:/.test(link);

  return (
    <Image
      source={link ? (stored ? { uri: link, cacheKey: path } : { uri: link }) : null}
      contentFit={fit}
      transition={crossfade ?? 150}
      // A new recycling key blanks the box before the next photo shows, which a fade must not do.
      recyclingKey={crossfade ? null : path}
      allowDownscaling={!full}
      accessibilityLabel="Photo"
      style={[fit === 'cover' && { backgroundColor: soft }, style]}
    />
  );
}

type PhotoImageProps = Pick<StoredPhotoProps, 'fit' | 'full' | 'crossfade' | 'style'> & {
  photo: JournalPhotoRow;
};

/** One journal photo. */
export function PhotoImage({ photo, ...rest }: PhotoImageProps) {
  const { photoLink } = useJournal();
  return <StoredPhoto link={photoLink(photo)} path={photo.storage_path} {...rest} />;
}
