import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { canRemovePhoto, type JournalPhotoRow } from '@/features/journal/journal';
import { useJournal } from '@/features/journal/journal-provider';
import { PhotoImage } from '@/features/journal/photo-image';
import { PhotoViewer } from '@/features/journal/photo-viewer';

/** The most photos in a row. An entry with only one or two shows them larger. */
const PER_ROW = 3;

/**
 * One entry's photos as a grid of squares. Tapping a photo opens it large, where you can swipe
 * through the entry's other photos, zoom in, and save one to your phone.
 */
export function EntryPhotos({ photos }: { photos: JournalPhotoRow[] }) {
  const { meId, photoLink, removePhoto } = useJournal();
  const [viewing, setViewing] = useState<string | null>(null);

  if (photos.length === 0) {
    return null;
  }

  const perRow = Math.min(PER_ROW, photos.length);
  const rows: JournalPhotoRow[][] = [];
  for (let start = 0; start < photos.length; start += perRow) {
    rows.push(photos.slice(start, start + perRow));
  }

  return (
    <View style={styles.grid}>
      {rows.map((row, rowIndex) => (
        <View key={row[0].id} style={styles.row}>
          {row.map((photo, index) => (
            <Pressable
              key={photo.id}
              accessibilityRole="imagebutton"
              accessibilityLabel={`Open photo ${rowIndex * perRow + index + 1} of ${photos.length}`}
              onPress={() => setViewing(photo.id)}
              style={({ pressed }) => [styles.cell, perRow === 1 && styles.alone, pressed && styles.pressed]}>
              <PhotoImage photo={photo} style={styles.photo} />
            </Pressable>
          ))}
          {/* Empty squares keep a short last row the same size as the others. */}
          {Array.from({ length: perRow - row.length }, (_, index) => (
            <View key={index} style={styles.cell} />
          ))}
        </View>
      ))}

      <PhotoViewer
        photos={photos}
        photoId={viewing}
        onChange={setViewing}
        linkOf={photoLink}
        onRemove={removePhoto}
        canRemove={(photo) => canRemovePhoto(photo, meId)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    gap: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  cell: {
    flex: 1,
    aspectRatio: 1,
  },
  // A single photo gets the full width, a little wider than tall.
  alone: {
    aspectRatio: 4 / 3,
  },
  photo: {
    flex: 1,
    borderRadius: Radius.small,
  },
  pressed: {
    opacity: 0.8,
  },
});
