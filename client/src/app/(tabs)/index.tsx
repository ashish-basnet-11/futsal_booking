import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DateStrip } from '@/components/date-strip';
import { MiniPitch } from '@/components/pitch';
import { Txt } from '@/components/txt';
import { Button, ErrorNote, Loading, Page } from '@/components/ui';
import { getAllSlots, getVenues, type Court, type Slot, type Venue } from '@/lib/api';
import { formatDate, formatRupees, formatTime, upcomingDates } from '@/lib/format';
import { colors, useWide } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

export default function CourtsScreen() {
  const wide = useWide();
  const [dates] = useState(() => upcomingDates(31)); // today plus the API's 30-day limit
  const [date, setDate] = useState(dates[0]);
  const venues = useLoad('venues', getVenues);
  const days = useLoad(`all|${date}`, (signal) => getAllSlots(date, signal));
  const error = venues.error ?? days.error;
  const full = days.data && days.data.length > 0 && !days.data.some((d) => d.slots.some((s) => s.available));
  const nextDate = dates[dates.indexOf(date) + 1];

  function retry() {
    venues.reload();
    days.reload();
  }

  return (
    <Page>
      <Txt variant="display">Find a free court</Txt>
      <DateStrip dates={dates} selected={date} onSelect={setDate} />
      {full && nextDate && !error && (
        <View style={styles.full}>
          <Txt>No court is free {date === dates[0] ? 'for the rest of today' : `on ${formatDate(date)}`}.</Txt>
          <Button label={`See ${formatDate(nextDate)}`} onPress={() => setDate(nextDate)} />
        </View>
      )}
      {error ? (
        <ErrorNote message={error} onRetry={retry} />
      ) : !venues.data ? (
        <Loading />
      ) : venues.data.length === 0 ? (
        <Txt>No futsals are listed yet. If you run one, add it from your account.</Txt>
      ) : (
        venues.data.map((venue) => (
          <View key={venue.id} style={styles.venue}>
            <View>
              <Txt variant="title">{venue.name}</Txt>
              <Txt color={colors.muted}>{venue.address}</Txt>
            </View>
            <View style={[styles.courts, wide && styles.courtsWide]}>
              {venue.courts.map((court) => (
                <View key={court.id} style={wide && styles.half}>
                  <CourtRow
                    court={court}
                    venue={venue}
                    date={date}
                    slots={days.data?.find((d) => d.courtId === court.id)?.slots}
                  />
                </View>
              ))}
            </View>
          </View>
        ))
      )}
    </Page>
  );
}

function CourtRow({ court, venue, date, slots }: { court: Court; venue: Venue; date: string; slots?: Slot[] }) {
  return (
    <Link href={{ pathname: '/court/[id]', params: { id: court.id, date } }} asChild>
      <Pressable accessibilityLabel={`${court.name}, ${slots ? summary(slots) : 'loading'}`} style={styles.court}>
        <View style={styles.row}>
          <Txt variant="heading">{court.name}</Txt>
          <Txt variant="strong" color={slots?.some((s) => s.available) ? colors.turf : colors.muted}>
            {slots ? summary(slots) : ' '}
          </Txt>
        </View>
        <MiniPitch slots={slots} />
        <View style={styles.row}>
          <Txt variant="small" color={colors.muted}>{formatTime(venue.opensAt)}</Txt>
          <Txt variant="small" color={colors.muted}>{slots ? prices(slots) : ' '}</Txt>
          <Txt variant="small" color={colors.muted}>{formatTime(venue.closesAt)}</Txt>
        </View>
      </Pressable>
    </Link>
  );
}

function summary(slots: Slot[]) {
  const free = slots.filter((s) => s.available);
  if (free.length === 0) return 'Nothing free';
  return `${free.length} ${free.length === 1 ? 'hour' : 'hours'} free from ${formatTime(free[0].startsAt)}`;
}

function prices(slots: Slot[]) {
  const all = slots.filter((s) => s.available).map((s) => s.pricePaisa);
  if (all.length === 0) return ' ';
  const [low, high] = [Math.min(...all), Math.max(...all)];
  return low === high ? `${formatRupees(low)} an hour` : `${formatRupees(low)} to ${formatRupees(high)} an hour`;
}

const styles = StyleSheet.create({
  full: { gap: 12, alignItems: 'flex-start' },
  venue: { gap: 16, marginTop: 8 },
  courts: { gap: 24 },
  courtsWide: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 32 },
  half: { width: '48%' },
  court: { gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
});
