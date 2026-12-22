import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DateStrip } from '@/components/date-strip';
import { Pitch } from '@/components/pitch';
import { Txt } from '@/components/txt';
import { Button, ErrorNote, Loading } from '@/components/ui';
import { ApiError, getSlots, getVenues, holdSlot, type Slot } from '@/lib/api';
import { formatDate, formatRupees, formatTimeRange, upcomingDates } from '@/lib/format';
import { useSession } from '@/lib/session';
import { colors, useWide } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

export default function CourtScreen() {
  const params = useLocalSearchParams<{ id: string; date?: string }>();
  const { id } = params;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const wide = useWide();
  const { user } = useSession();

  const [dates] = useState(() => upcomingDates(31)); // today plus the API's 30-day limit
  const [date, setDate] = useState(() => dates.find((d) => d === params.date) ?? dates[0]);
  const [selectedStart, setSelectedStart] = useState<string | null>(null);
  const [holding, setHolding] = useState(false);
  const [holdError, setHoldError] = useState<string | null>(null);

  const venues = useLoad('venues', getVenues);
  // Hours that have already started are left out, since nobody can book them.
  const slots = useLoad(`${id}|${date}`, async (signal) =>
    (await getSlots(id, date, signal)).filter((s) => Date.parse(s.startsAt) > Date.now()),
  );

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
      router.dismissTo('/bookings');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return router.push('/login');
      setHoldError((error as Error).message);
      setSelectedStart(null);
      slots.reload(); // Someone may have taken it, so show what's really free.
    } finally {
      setHolding(false);
    }
  }

  const choice = (
    <>
      {holdError && <ErrorNote message={holdError} />}
      {selected && (
        <View style={[styles.choice, wide && styles.choiceWide]}>
          <View style={styles.choiceText}>
            <Txt variant="title">{formatTimeRange(selected.startsAt, selected.endsAt)}</Txt>
            <Txt color={colors.muted}>
              {formatDate(selected.startsAt)}, {formatRupees(selected.pricePaisa)}
            </Txt>
          </View>
          <Button
            label={holding ? 'Holding…' : user ? 'Hold court' : 'Log in to hold'}
            busy={holding}
            onPress={() => hold(selected)}
          />
          {wide && <Txt color={colors.muted}>We keep it for you for 10 minutes.</Txt>}
        </View>
      )}
    </>
  );

  const pitch = slots.error ? (
    <ErrorNote message={slots.error} onRetry={slots.reload} />
  ) : !slots.data ? (
    <Loading />
  ) : slots.data.length === 0 ? (
    <Txt>No hours left {date === dates[0] ? 'today' : `on ${formatDate(date)}`}. Try another day.</Txt>
  ) : (
    <>
      {!slots.data.some((s) => s.available) && <Txt>Every hour is taken on {formatDate(date)}. Try another day.</Txt>}
      <Pitch
        slots={slots.data}
        selected={selected}
        disabled={holding}
        onSelect={(slot) => {
          setSelectedStart(slot.startsAt);
          setHoldError(null);
        }}
      />
    </>
  );

  return (
    <View style={styles.screen}>
      <ScrollView>
        <View style={[styles.page, wide && styles.pageWide]}>
          <View style={[styles.about, wide && styles.aboutWide]}>
            {venue && court && (
              <View>
                <Txt variant="display">{court.name}</Txt>
                <Txt color={colors.muted}>{venue.name}, {venue.address}</Txt>
              </View>
            )}
            <DateStrip dates={dates} selected={date} onSelect={chooseDate} />
            {wide && (selected || holdError ? choice : <Txt>Choose an hour on the pitch.</Txt>)}
          </View>
          <View style={[styles.pitch, wide && styles.pitchWide]}>{pitch}</View>
        </View>
      </ScrollView>
      {!wide && (selected || holdError) && (
        <View style={[styles.bar, { paddingBottom: 12 + insets.bottom }]}>{choice}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  page: { width: '100%', maxWidth: 1080, alignSelf: 'center', padding: 16, paddingTop: 4, paddingBottom: 32, gap: 20 },
  pageWide: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 32, gap: 48 },
  about: { gap: 20 },
  aboutWide: {
    flex: 1,
    minWidth: 0,
    // Keeps the hold button in view while the pitch scrolls. Browsers only, and React Native has no type for it.
    ...Platform.select({ web: { position: 'sticky' as 'relative', top: 16 } }),
  },
  pitch: { gap: 16 },
  pitchWide: { width: 440 },
  bar: { backgroundColor: colors.chalk, borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: 16, paddingTop: 12 },
  choice: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  choiceWide: { flexDirection: 'column', alignItems: 'flex-start', gap: 16 },
  choiceText: { flexGrow: 1 },
});
