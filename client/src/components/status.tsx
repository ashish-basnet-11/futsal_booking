import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Txt } from '@/components/txt';
import { colors } from '@/lib/theme';

/** Whether a booking is held, confirmed, or (with no kind) no longer active. */
export function Status({ kind, children }: { kind?: 'held' | 'confirmed'; children: ReactNode }) {
  return (
    <View style={[kind && styles.tag, kind === 'held' && styles.held, kind === 'confirmed' && styles.confirmed]}>
      <Txt
        variant={kind ? 'strong' : 'small'}
        color={kind === 'confirmed' ? colors.chalk : kind ? colors.ink : colors.muted}
        style={styles.text}>
        {children}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 4 },
  held: { backgroundColor: colors.bib },
  confirmed: { backgroundColor: colors.turf },
  text: { fontVariant: ['tabular-nums'] },
});
