import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Calendar } from '@/components/calendar';
import { Pitch } from '@/components/pitch';
import { Txt } from '@/components/txt';
import { Button, ErrorNote, Loading, columns } from '@/components/ui';
import { getSlots, getVenues } from '@/lib/api';
import { formatDate, formatRupees, formatTimeRange, upcomingDates } from '@/lib/format';
import { colors, PAGE_WIDTH, steadyScroll, sticky, useWide } from '@/lib/theme';
import { useHold } from '@/lib/use-hold';
import { useLoad } from '@/lib/use-load';

export default function CourtScreen() {
  const params = useLocalSearchParams<{ id: string; date?: string }>();
  const { id } = params;
  const insets = useSafeAreaInsets();
  const wide = useWide();

  const [dates] = useState(() => upcomingDates(31)); // today plus the API's 30-day limit
  const [date, setDate] = useState(() => dates.find((d) => d === params.date) ?? dates[0]);
  const [selectedStart, setSelectedStart] = useState<string | null>(null);

  const venues = useLoad('venues', getVenues);
  // Hours that have already started are left out, since nobody can book them.
  const slots = useLoad(`${id}|${date}`, async (signal) =>
    (await getSlots(id, date, signal)).filter((s) => Date.parse(s.startsAt) > Date.now()),
  );

  const { hold, holding, error: holdError, clearError, label } = useHold(() => {
    setSelectedStart(null);
    slots.reload(); // Someone may have taken it, so show what's really free.
  });

  const venue = venues.data?.find((v) => v.courts.some((c) => c.id === id));
  const court = venue?.courts.find((c) => c.id === id);
  const selected = slots.data?.find((s) => s.startsAt === selectedStart && s.available);

  function chooseDate(next: string) {
    setDate(next);
    setSelectedStart(null);
    clearError();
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
            label={label}
            busy={holding}
            onPress={() => hold(id, selected.startsAt)}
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
          clearError();
        }}
      />
    </>
  );

  return (
    <View style={styles.screen}>
      <ScrollView style={steadyScroll}>
        <View style={[styles.page, wide && styles.pageWide]}>
          <View style={[styles.about, wide && [columns.main, sticky]]}>
            {venue && court && (
              <View>
                <Txt variant="display">{court.name}</Txt>
                <Txt color={colors.muted}>{venue.name}, {venue.address}</Txt>
              </View>
            )}
            <Calendar dates={dates} selected={date} onSelect={chooseDate} />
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
  page: { width: '100%', maxWidth: PAGE_WIDTH, alignSelf: 'center', padding: 16, paddingTop: 4, paddingBottom: 32, gap: 20 },
  pageWide: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 32, paddingTop: 20, gap: 48 },
  about: { gap: 20 },
  pitch: { gap: 16 },
  pitchWide: { width: 440 },
  bar: { backgroundColor: colors.chalk, borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: 16, paddingTop: 12 },
  choice: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  choiceWide: { flexDirection: 'column', alignItems: 'flex-start', gap: 16 },
  choiceText: { flexGrow: 1 },
});
