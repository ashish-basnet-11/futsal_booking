import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Column, ErrorNote, Loading } from '@/components/ui';
import { ApiError, getSlots, getVenues, holdSlot, type Slot } from '@/lib/api';
import { dateParts, formatDate, formatRupees, formatTime, hourOf, upcomingDates } from '@/lib/format';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

const PERIODS = [
  { name: 'Morning', from: 0, to: 12 },
  { name: 'Afternoon', from: 12, to: 17 },
  { name: 'Evening', from: 17, to: 24 },
];

export default function CourtScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useSession();

  const [dates] = useState(() => upcomingDates(31)); // today plus the API's 30-day limit
  const [date, setDate] = useState(dates[0]);
  const [selectedStart, setSelectedStart] = useState<string | null>(null);
  const [holding, setHolding] = useState(false);
  const [holdError, setHoldError] = useState<string | null>(null);

  const venues = useLoad('venues', getVenues);
  const slots = useLoad(`${id}|${date}`, (signal) => getSlots(id, date, signal));

  const venue = venues.data?.find((v) => v.courts.some((c) => c.id === id));
  const court = venue?.courts.find((c) => c.id === id);
  const selected = slots.data?.find((s) => s.startsAt === selectedStart && s.available);

  function chooseDate(next: string) {
    setDate(next);
    setSelectedStart(null);
    setHoldError(null);
  }

  async function hold(slot: Slot) {
    // Logging in comes back to this screen, with the slot still selected.
    if (!user) return router.push('/login');
    setHolding(true);
    setHoldError(null);
    try {
      await holdSlot(id, slot.startsAt);
      setSelectedStart(null);
      router.push('/bookings');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return router.push('/login');
      setHoldError((error as Error).message);
      setSelectedStart(null);
      slots.reload(); // Someone may have taken it, so show what's really free.
    } finally {
      setHolding(false);
    }
  }

  return (
    <View style={styles.screen}>
      <ScrollView>
        <Column>
          {venue && court && (
            <View>
              <Text accessibilityRole="header" style={styles.title}>{court.name}</Text>
              <Text style={styles.muted}>{venue.name}, {venue.address}</Text>
            </View>
          )}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dates}>
            {dates.map((d, i) => {
              const { weekday, day, month } = dateParts(d);
              const active = d === date;
              return (
                <Pressable
                  key={d}
                  accessibilityRole="button"
                  accessibilityLabel={formatDate(d)}
                  accessibilityState={{ selected: active }}
                  aria-pressed={active}
                  onPress={() => chooseDate(d)}
                  style={[styles.date, active && styles.dateActive]}>
                  <Text style={[styles.dateSmall, active && styles.onPitch]}>{i === 0 ? 'Today' : weekday}</Text>
                  <Text style={[styles.dateDay, active && styles.onPitch]}>{day}</Text>
                  <Text style={[styles.dateSmall, active && styles.onPitch]}>{month}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {slots.error ? (
            <ErrorNote message={slots.error} onRetry={slots.reload} />
          ) : !slots.data ? (
            <Loading />
          ) : !slots.data.some((s) => s.available) ? (
            <Text style={styles.muted}>No free slots on {formatDate(date)}. Try another day.</Text>
          ) : (
            PERIODS.map((period) => {
              const inPeriod = slots.data!.filter(
                (s) => hourOf(s.startsAt) >= period.from && hourOf(s.startsAt) < period.to,
              );
              if (inPeriod.length === 0) return null;
              return (
                <View key={period.name} style={styles.period}>
                  <Text accessibilityRole="header" style={styles.periodName}>{period.name}</Text>
                  <View style={styles.grid}>
                    {inPeriod.map((slot) => (
                      <SlotButton
                        key={slot.startsAt}
                        slot={slot}
                        selected={slot === selected}
                        disabled={holding}
                        onPress={() => {
                          setSelectedStart(slot.startsAt);
                          setHoldError(null);
                        }}
                      />
                    ))}
                  </View>
                </View>
              );
            })
          )}
        </Column>
      </ScrollView>

      {holdError && (
        <View style={{ paddingBottom: insets.bottom }}>
          <Column>
            <ErrorNote message={holdError} />
          </Column>
        </View>
      )}

      {selected && (
        <View style={[styles.bar, { paddingBottom: 12 + insets.bottom }]}>
          <View style={styles.barInner}>
            <View style={styles.barText}>
              <Text style={styles.barTime}>
                {formatTime(selected.startsAt)} to {formatTime(selected.endsAt)}
              </Text>
              <Text style={styles.barDetail}>
                {formatDate(selected.startsAt)}, {formatRupees(selected.pricePaisa)}
              </Text>
            </View>
            <Button label={holding ? 'Holding…' : user ? 'Hold slot' : 'Log in to hold'} busy={holding} onPress={() => hold(selected)} />
          </View>
        </View>
      )}
    </View>
  );
}

function SlotButton(props: { slot: Slot; selected: boolean; disabled: boolean; onPress: () => void }) {
  const { slot, selected } = props;
  const time = formatTime(slot.startsAt);
  const detail = slot.available ? formatRupees(slot.pricePaisa) : 'Unavailable';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${time}, ${detail}`}
      accessibilityState={{ selected, disabled: !slot.available }}
      aria-pressed={selected}
      disabled={!slot.available || props.disabled}
      onPress={props.onPress}
      style={[styles.slot, !slot.available && styles.slotTaken, selected && styles.slotSelected]}>
      <Text style={[styles.slotTime, !slot.available && styles.takenText]}>{time}</Text>
      <Text style={[styles.slotPrice, selected && styles.slotPriceSelected]}>{detail}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  muted: { color: colors.muted, fontSize: 15 },
  dates: { gap: 8 },
  date: {
    width: 60,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    alignItems: 'center',
  },
  dateActive: { backgroundColor: colors.pitch, borderColor: colors.pitch },
  dateSmall: { color: colors.muted, fontSize: 13 },
  dateDay: { color: colors.text, fontSize: 20, fontWeight: '800' },
  onPitch: { color: '#FFFFFF' },
  period: { gap: 8 },
  periodName: { color: colors.text, fontSize: 17, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slot: {
    width: 106,
    minHeight: 60,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotTaken: { backgroundColor: 'transparent', borderStyle: 'dashed' },
  slotSelected: { backgroundColor: colors.ball, borderColor: colors.pitch },
  slotTime: { color: colors.text, fontSize: 16, fontWeight: '700' },
  takenText: { color: colors.muted, fontWeight: '400', textDecorationLine: 'line-through' },
  slotPrice: { color: colors.muted, fontSize: 13 },
  slotPriceSelected: { color: colors.pitchDark },
  bar: { backgroundColor: colors.pitch, paddingHorizontal: 16, paddingTop: 12 },
  barInner: { width: '100%', maxWidth: 688, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 12 },
  barText: { flex: 1 },
  barTime: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  barDetail: { color: '#D5E5DC', fontSize: 14 },
});
