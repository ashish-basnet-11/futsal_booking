import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PhotoGrid } from '@/components/photos';
import { Txt } from '@/components/txt';
import { ErrorNote, SecondaryButton } from '@/components/ui';
import { addPhoto, arrangePhotos, MAX_PHOTOS, removePhoto, type OwnedVenue } from '@/lib/api';
import { pickPhotos } from '@/lib/pick-photos';
import { colors } from '@/lib/theme';

/** Every change here is saved straight away, apart from the form below it. */
export function PhotoEditor({ venue }: { venue: OwnedVenue }) {
  const [photoIds, setPhotoIds] = useState(venue.photoIds);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(label: string, work: () => Promise<void>) {
    setProgress(label);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setProgress(null);
    }
  }

  const add = () =>
    run('Choosing…', async () => {
      const photos = await pickPhotos(MAX_PHOTOS - photoIds.length);
      // One by one, so a photo that fails doesn't undo the ones before it.
      for (const [i, photo] of photos.entries()) {
        setProgress(photos.length === 1 ? 'Adding…' : `Adding ${i + 1} of ${photos.length}…`);
        const { id } = await addPhoto(venue.id, photo);
        setPhotoIds((ids) => [...ids, id]);
      }
    });

  const makeCover = (id: string) =>
    run('Saving…', async () => {
      const order = [id, ...photoIds.filter((other) => other !== id)];
      await arrangePhotos(venue.id, order);
      setPhotoIds(order);
    });

  const remove = (id: string) =>
    run('Removing…', async () => {
      await removePhoto(id);
      setPhotoIds((ids) => ids.filter((other) => other !== id));
    });

  return (
    <View style={styles.section}>
      <View>
        <Txt variant="heading">Photos</Txt>
        <Txt color={colors.muted}>
          Show players the pitch, the lights and the changing rooms. You can add up to {MAX_PHOTOS}, and the cover is what
          they see first.
        </Txt>
      </View>
      {photoIds.length > 0 && <PhotoGrid photoIds={photoIds} busy={progress !== null} onMakeCover={makeCover} onRemove={remove} />}
      {error && <ErrorNote message={error} />}
      {photoIds.length < MAX_PHOTOS && (
        <View style={styles.actions}>
          <SecondaryButton label={progress ?? 'Add photos'} busy={progress !== null} onPress={add} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  actions: { flexDirection: 'row' },
});
