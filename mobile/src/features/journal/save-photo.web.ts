/**
 * In a browser, "save to this device" is a download: the picture is fetched and handed to the
 * browser as a file to keep.
 *
 * @param link  where the photo loads from
 * @param name  a file name for it, without an ending
 */
export async function savePhotoToPhone(link: string, name: string): Promise<void> {
  const answer = await fetch(link);
  if (!answer.ok) {
    throw new Error('The photo could not be downloaded.');
  }
  const blob = await answer.blob();
  const address = URL.createObjectURL(blob);

  const anchor = document.createElement('a');
  anchor.href = address;
  anchor.download = `${name}.${blob.type === 'image/svg+xml' ? 'svg' : 'jpg'}`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Give the browser a moment to start the download before the address stops working.
  setTimeout(() => URL.revokeObjectURL(address), 10_000);
}
