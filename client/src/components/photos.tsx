import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, View } from 'react-native';

import { Strip } from '@/components/strip';
import { Txt } from '@/components/txt';
import { SecondaryButton, TextButton } from '@/components/ui';
import { photoUrl } from '@/lib/api';
import { colors } from '@/lib/theme';

const CHALK = 'rgba(255, 255, 255, 0.5)';

/** The futsal's first photo, or a drawing of a pitch until it has one. The name is next to it, so it isn't read out. */
export function Cover({ photoIds }: { photoIds: string[] }) {
  return (
    <View aria-hidden style={styles.cover}>
      {photoIds.length > 0 ? (
        <Image source={{ uri: photoUrl(photoIds[0], 'small') }} style={styles.fill} />
      ) : (
        <View style={styles.lines}>
          <View style={styles.halfway} />
          <View style={styles.circle} />
        </View>
      )}
    </View>
  );
}

/** Photos side by side for players. Pressing one shows it large. */
export function PhotoStrip({ photoIds, name }: { photoIds: string[]; name: string }) {
  const [open, setOpen] = useState<number | null>(null);
  if (photoIds.length === 0) return null;
  return (
    <>
      <Strip label="photos" gap={8}>
        {photoIds.map((id, i) => (
          <Pressable
            key={id}
            accessibilityRole="button"
            accessibilityLabel={`Photo ${i + 1} of ${photoIds.length} of ${name}, show it large`}
            onPress={() => setOpen(i)}
            style={({ pressed }) => [styles.slide, pressed && styles.pressed]}>
            <Image source={{ uri: photoUrl(id, 'small') }} style={styles.fill} />
          </Pressable>
        ))}
      </Strip>
      {open !== null && <Viewer photoIds={photoIds} name={name} at={open} onMove={setOpen} onClose={() => setOpen(null)} />}
    </>
  );
}

function Viewer(props: { photoIds: string[]; name: string; at: number; onMove: (at: number) => void; onClose: () => void }) {
  const { photoIds, at } = props;
  return (
    <Modal visible animationType="fade" onRequestClose={props.onClose}>
      <View style={styles.viewer}>
        <Image
          source={{ uri: photoUrl(photoIds[at], 'large') }}
          resizeMode="contain"
          accessibilityLabel={`Photo ${at + 1} of ${photoIds.length} of ${props.name}`}
          style={styles.large}
        />
        <View style={styles.controls}>
          <SecondaryButton label="Close" onPress={props.onClose} />
          {photoIds.length > 1 && (
            <>
              <Txt style={styles.count}>{at + 1} of {photoIds.length}</Txt>
              <SecondaryButton label="Next" onPress={() => props.onMove((at + 1) % photoIds.length)} />
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

/** Photos with what the owner, or an admin, can do to each one. */
export function PhotoGrid(props: {
  photoIds: string[];
  busy: boolean;
  onMakeCover?: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const { photoIds, busy, onMakeCover } = props;
  const [asking, setAsking] = useState<string | null>(null);
  return (
    <View style={styles.grid}>
      {photoIds.map((id, i) => {
        const which = `photo ${i + 1}`;
        return (
          <View key={id} style={styles.tile}>
            <View style={styles.frame}>
              <Image source={{ uri: photoUrl(id, 'small') }} accessibilityLabel={`Photo ${i + 1}`} style={styles.fill} />
            </View>
            <View style={styles.actions}>
              {asking === id ? (
                <>
                  <TextButton label="Remove it" hint={`Yes, remove ${which}`} disabled={busy} onPress={() => props.onRemove(id)} />
                  <TextButton label="Keep" hint={`Keep ${which}`} disabled={busy} onPress={() => setAsking(null)} />
                </>
              ) : (
                <>
                  {i === 0 ? (
                    <Txt variant="strong">Cover</Txt>
                  ) : (
                    onMakeCover && (
                      <TextButton label="Make cover" hint={`Make ${which} the cover`} disabled={busy} onPress={() => onMakeCover(id)} />
                    )
                  )}
                  <TextButton label="Remove" hint={`Remove ${which}`} disabled={busy} onPress={() => setAsking(id)} />
                </>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  pressed: { opacity: 0.8 },
  cover: { width: 72, height: 72, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.turf },
  lines: { position: 'absolute', inset: 6, borderWidth: 2, borderColor: CHALK, alignItems: 'center', justifyContent: 'center' },
  halfway: { position: 'absolute', left: 0, right: 0, height: 2, backgroundColor: CHALK },
  circle: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: CHALK },
  slide: { width: 240, height: 180, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.line },
  viewer: { flex: 1, backgroundColor: colors.page },
  large: { flex: 1, width: '100%', minHeight: 0 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 16, paddingBottom: 32 },
  count: { minWidth: 56, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { flexGrow: 1, flexBasis: 150, maxWidth: 240 },
  frame: { aspectRatio: 4 / 3, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.line },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, gap: 8 },
});
