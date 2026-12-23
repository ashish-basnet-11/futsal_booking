import { useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { colors, useWide } from '@/lib/theme';

type Props = {
  children: ReactNode;
  /** What the arrows show more of, such as "days". */
  label: string;
  gap: number;
  /** Where to begin, so a choice further along is in view. */
  startAt?: number;
};

/** A row that scrolls sideways. Fingers swipe it, and wide screens get arrows, because a mouse can't. */
export function Strip({ children, label, gap, startAt = 0 }: Props) {
  const wide = useWide();
  const scroller = useRef<ScrollViewInstance>(null);
  const [x, setX] = useState(0);
  const [width, setWidth] = useState(0);
  const [content, setContent] = useState(0);

  // Leaves a little of the last page in view, so nobody loses their place.
  const move = (sign: 1 | -1) => scroller.current?.scrollTo({ x: Math.max(0, x + sign * (width - 2 * ARROW)), animated: true });

  return (
    <View>
      <ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => setX(e.nativeEvent.contentOffset.x)}
        onContentSizeChange={setContent}
        onLayout={(e) => {
          setWidth(e.nativeEvent.layout.width);
          if (startAt > 0) scroller.current?.scrollTo({ x: startAt, animated: false });
        }}
        style={styles.strip}
        contentContainerStyle={{ gap }}>
        {children}
      </ScrollView>
      {wide && x > 1 && <Arrow side="left" label={`Earlier ${label}`} onPress={() => move(-1)} />}
      {wide && x + width < content - 1 && <Arrow side="right" label={`Later ${label}`} onPress={() => move(1)} />}
    </View>
  );
}

function Arrow({ side, label, onPress }: { side: 'left' | 'right'; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.arrow, side === 'left' ? styles.left : styles.right, pressed && styles.pressed]}>
      <View style={[styles.chevron, side === 'left' ? styles.pointLeft : styles.pointRight]} />
    </Pressable>
  );
}

const ARROW = 36;

const styles = StyleSheet.create({
  strip: { flexGrow: 0 },
  // One pixel larger than the row, or the edge of a covered item can show.
  arrow: {
    position: 'absolute',
    top: -1,
    bottom: -1,
    width: ARROW,
    justifyContent: 'center',
    backgroundColor: colors.page, // Covers the item that is cut off underneath.
  },
  left: { left: -1, alignItems: 'flex-start', paddingLeft: 6 },
  right: { right: -1, alignItems: 'flex-end', paddingRight: 6 },
  pressed: { opacity: 0.8 },
  chevron: { width: 11, height: 11, borderColor: colors.ink, borderTopWidth: 2.5, borderRightWidth: 2.5 },
  pointLeft: { transform: [{ rotate: '-135deg' }] },
  pointRight: { transform: [{ rotate: '45deg' }] },
});
