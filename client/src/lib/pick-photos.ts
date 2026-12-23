import { File } from 'expo-file-system';
import { launchImageLibraryAsync } from 'expo-image-picker';

/** Lets the owner choose up to `limit` photos. Empty if they changed their mind. */
export async function pickPhotos(limit: number): Promise<Blob[]> {
  const picked = await launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: limit,
    quality: 0.8, // Phones only. Makes the upload smaller, and the server shrinks it further.
  });
  // Browsers give the file itself and phones give its address.
  // Browsers ignore the limit, so the rest is left out here.
  return (picked.assets ?? []).slice(0, limit).map((asset) => asset.file ?? new File(asset.uri));
}
