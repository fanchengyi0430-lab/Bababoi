/**
 * The contents of a picked or resized image, ready to upload. In a browser such an image is a
 * `blob:` or `data:` address, which is read by fetching it.
 */
export async function readFileBytes(uri: string): Promise<ArrayBuffer> {
  const response = await fetch(uri);
  return response.arrayBuffer();
}
