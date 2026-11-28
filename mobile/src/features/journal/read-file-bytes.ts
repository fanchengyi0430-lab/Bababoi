import { File } from 'expo-file-system';

/**
 * The contents of a file on this phone, ready to upload.
 * (A browser reads files differently: see `read-file-bytes.web.ts`.)
 */
export function readFileBytes(uri: string): Promise<ArrayBuffer> {
  return new File(uri).arrayBuffer();
}
