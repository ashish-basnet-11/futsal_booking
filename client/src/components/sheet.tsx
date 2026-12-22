import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { colors } from '@/lib/theme';

export type Snap = 'low' | 'middle' | 'high';

/** How tall the sheet is at each stop, inside a screen of the given height. */
export function snapHeights(screen: number): Record<Snap, number> {
  return { low: 92, middle: Math.min(Math.max(300, screen * 0.52), screen - 72), high: screen - 72 };
}

/** A panel over the map that is dragged up and down by its top edge, or pressed to open and close. */
export function Sheet(props: {
  screen: number;
  snap: Snap;
  onSnap: (snap: Snap) => void;
  header: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { screen, snap, onSnap } = props;
  const heights = useMemo(() => snapHeights(screen), [screen]);
  const [height] = useState(() => new Animated.Value(heights[snap]));

  useEffect(() => {
    const move = Animated.spring(height, { toValue: heights[snap], bounciness: 0, speed: 18, useNativeDriver: false });
    move.start();
    return () => move.stop();
  }, [height, heights, snap]);

  const drag = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => height.setValue(Math.min(heights.high, Math.max(heights.low, heights[snap] - g.dy))),
        onPanResponderRelease: (_, g) => {
          // A quick flick goes one stop further than where the finger let go.
          const end = heights[snap] - g.dy - g.vy * 120;
          const stops = Object.keys(heights) as Snap[];
          const nearest = stops.reduce((a, b) => (Math.abs(heights[b] - end) < Math.abs(heights[a] - end) ? b : a));
          if (nearest === snap) Animated.spring(height, { toValue: heights[snap], bounciness: 0, useNativeDriver: false }).start();
          else onSnap(nearest);
        },
      }),
    [height, heights, onSnap, snap],
  );

  return (
    <Animated.View style={[styles.sheet, { height }]}>
      <View {...drag.panHandlers} style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={snap === 'high' ? 'Show the map' : 'Show more'}
          onPress={() => onSnap(snap === 'low' ? 'middle' : snap === 'middle' ? 'high' : 'middle')}
          style={styles.handleArea}>
          <View style={styles.handle} />
        </Pressable>
        {props.header}
      </View>
      <ScrollView style={styles.body} contentContainerStyle={styles.content}>{props.children}</ScrollView>
      {props.footer}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
    backgroundColor: colors.page,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: 1,
    borderColor: colors.line,
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    // Without this a phone's browser scrolls the page instead. React Native has no type for it.
    ...Platform.select({ web: { touchAction: 'none', userSelect: 'none', cursor: 'grab' } as object }),
  },
  handleArea: { alignSelf: 'center', paddingHorizontal: 40, paddingTop: 10, paddingBottom: 10 },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.muted },
  body: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 24, gap: 16 },
});
