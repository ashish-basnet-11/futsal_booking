import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/txt';
import type { Slot } from '@/lib/api';
import { formatRupees, formatTime } from '@/lib/format';
import { colors } from '@/lib/theme';

const STRIPE = 52;
const BALL = 26;

const stripeColor = (slot: Slot, i: number) =>
  slot.available ? (i % 2 ? colors.turfAlt : colors.turf) : i % 2 ? colors.wornAlt : colors.worn;

/**
 * One day on a court, drawn as a pitch. Every mown stripe is an hour, from opening time at one goal
 * line to closing time at the other. The ball starts on the centre spot and rolls to the chosen hour.
 */
export function Pitch(props: { slots: Slot[]; selected?: Slot; disabled: boolean; onSelect: (slot: Slot) => void }) {
  const { slots, selected } = props;
  // Between two stripes, so the halfway line never crosses the text.
  const middle = Math.round(slots.length / 2) * STRIPE;
  return (
    <View style={styles.pitch}>
      {slots.map((slot, i) => {
        const active = slot === selected;
        const time = formatTime(slot.startsAt);
        const detail = slot.available ? formatRupees(slot.pricePaisa) : 'Taken';
        const color = active ? colors.ink : slot.available ? colors.chalk : colors.muted;
        return (
          <Pressable
            key={slot.startsAt}
            accessibilityRole="button"
            accessibilityLabel={`${time}, ${detail}`}
            accessibilityState={{ selected: active, disabled: !slot.available }}
            aria-pressed={active}
            disabled={!slot.available || props.disabled}
            onPress={() => props.onSelect(slot)}
            style={({ pressed }) => [
              styles.stripe,
              { backgroundColor: active ? colors.bib : stripeColor(slot, i) },
              pressed && styles.pressed,
            ]}>
            <Txt variant="figure" color={color}>{time}</Txt>
            <Txt variant={active ? 'strong' : 'body'} color={color}>{detail}</Txt>
          </Pressable>
        );
      })}
      <View style={[styles.lines, styles.untouchable]}>
        <View style={[styles.box, { top: -72 }]} />
        <View style={[styles.box, { bottom: -72 }]} />
        <View style={[styles.halfway, { top: middle - 12 }]} />
        <View style={[styles.circle, { top: middle - 71 }]} />
      </View>
      <Ball y={(selected ? slots.indexOf(selected) * STRIPE + STRIPE / 2 : middle) - BALL / 2} />
    </View>
  );
}

function Ball({ y }: { y: number }) {
  const [position] = useState(() => new Animated.Value(y));
  const still = useRef(false);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      still.current = reduce;
    });
  }, []);

  useEffect(() => {
    if (still.current) return position.setValue(y);
    const roll = Animated.timing(position, {
      toValue: y,
      duration: 450,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    roll.start();
    return () => roll.stop();
  }, [y, position]);

  // Turns as far as a real ball of this size would over the same distance.
  const turn = Math.PI * BALL;
  const rotate = position.interpolate({ inputRange: [0, turn], outputRange: ['0deg', '360deg'] });
  return (
    <Animated.View style={[styles.ball, styles.untouchable, { transform: [{ translateY: position }, { rotate }] }]}>
      <View style={[styles.patch, { top: 7, left: 7 }]} />
      <View style={[styles.patch, { top: -5, left: 7 }]} />
      <View style={[styles.patch, { top: 14, left: -4 }]} />
      <View style={[styles.patch, { top: 14, left: 18 }]} />
    </Animated.View>
  );
}

/** The same day lying on its side, small enough to compare courts. Worn stripes can't be booked. */
export function MiniPitch({ slots }: { slots?: Slot[] }) {
  return (
    <View style={styles.mini}>
      {slots?.map((slot, i) => (
        <View key={slot.startsAt} style={[styles.miniStripe, { backgroundColor: stripeColor(slot, i) }]} />
      ))}
      <View style={[styles.lines, styles.miniLines, styles.untouchable]}>
        <View style={styles.miniHalfway} />
        <View style={styles.miniCircle} />
      </View>
    </View>
  );
}

const CHALK = 'rgba(255, 255, 255, 0.5)';

const styles = StyleSheet.create({
  untouchable: { pointerEvents: 'none' },
  pitch: { borderRadius: 6, overflow: 'hidden', backgroundColor: colors.turf },
  stripe: {
    height: STRIPE,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pressed: { opacity: 0.8 },
  lines: { position: 'absolute', inset: 9, borderWidth: 2, borderColor: CHALK, overflow: 'hidden', alignItems: 'center' },
  box: { position: 'absolute', width: 144, height: 144, borderRadius: 72, borderWidth: 2, borderColor: CHALK },
  halfway: { position: 'absolute', left: 0, right: 0, height: 2, backgroundColor: CHALK },
  circle: { position: 'absolute', width: 120, height: 120, borderRadius: 60, borderWidth: 2, borderColor: CHALK },
  ball: {
    position: 'absolute',
    top: 0,
    left: '50%',
    marginLeft: -BALL / 2,
    width: BALL,
    height: BALL,
    borderRadius: BALL / 2,
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.chalk,
    overflow: 'hidden',
  },
  patch: { position: 'absolute', width: 9, height: 9, borderRadius: 3, backgroundColor: colors.ink },
  mini: { height: 76, borderRadius: 6, overflow: 'hidden', flexDirection: 'row', backgroundColor: colors.worn },
  miniStripe: { flex: 1 },
  miniLines: { inset: 5, justifyContent: 'center' },
  miniHalfway: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: CHALK },
  miniCircle: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: CHALK },
});
