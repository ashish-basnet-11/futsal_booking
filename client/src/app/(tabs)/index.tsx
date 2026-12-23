import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { DateStrip } from '@/components/date-strip';
import { HourStrip } from '@/components/hour-strip';
import { OfferDetails, type Choice } from '@/components/offer-details';
import { OfferRow } from '@/components/offer-row';
import { PhotoStrip } from '@/components/photos';
import { Sheet, snapHeights, type Snap } from '@/components/sheet';
import { Txt } from '@/components/txt';
import { Button, ErrorNote, Loading, SecondaryButton } from '@/components/ui';
import { hasMap, VenueMap } from '@/components/venue-map';
import { getAllSlots, getVenues } from '@/lib/api';
import { formatDate, formatRupees, formatTimeRange, upcomingDates } from '@/lib/format';
import { findOffers, formatDistance, hoursIn } from '@/lib/futsals';
import { colors, useWide } from '@/lib/theme';
import { useHold } from '@/lib/use-hold';
import { useLoad } from '@/lib/use-load';
import { usePlace } from '@/lib/use-place';

export default function FindScreen() {
  const wide = useWide();
  const [height, setHeight] = useState(0);
  const [snap, setSnap] = useState<Snap>('middle');
  const [dates] = useState(() => upcomingDates(31)); // today plus the API's 30-day limit
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [todayOver, setTodayOver] = useState(false);
  const date = pickedDate ?? dates[todayOver ? 1 : 0];
  const [pickedHour, setPickedHour] = useState<number | null>(null);
  const [venueId, setVenueId] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ courtId: string; startsAt: string } | null>(null);
  const me = usePlace();

  const venues = useLoad('venues', getVenues);
  const days = useLoad(`all|${date}`, (signal) => getAllSlots(date, signal));
  const { hold, holding, error: holdError, clearError, label } = useHold(() => {
    setPicked(null);
    days.reload(); // Someone may have taken it, so show what's really free.
  });

  const hours = hoursIn(days.data);
  // Late in the evening, start on tomorrow instead of a map where nothing can be booked.
  if (!pickedDate && !todayOver && days.data?.length && hours.length === 0) setTodayOver(true);
  // 6 AM may be over today but fine tomorrow, so the picked hour is only ignored, not forgotten.
  const hour = pickedHour !== null && (!days.data || hours.includes(pickedHour)) ? pickedHour : null;
  const offers = findOffers(venues.data ?? [], days.data, hour, me.place);
  const open = offers.find((o) => o.venue.id === venueId);
  const choice = open && chosenSlot();
  const nextDate = dates[dates.indexOf(date) + 1];
  const error = venues.error ?? days.error;

  /** What the player tapped or, until they do, the cheapest court at the hour they asked for. */
  function chosenSlot(): Choice | undefined {
    if (!picked) return hour === null ? undefined : open!.matches[0];
    const slot = open!.courts
      .find((c) => c.court.id === picked.courtId)
      ?.slots.find((s) => s.startsAt === picked.startsAt && s.available);
    return slot && { courtId: picked.courtId, slot };
  }

  function show(id: string | null) {
    setVenueId(id);
    setPicked(null);
    clearError();
    if (id && snap === 'low') setSnap('middle');
  }

  function chooseDate(next: string) {
    setPickedDate(next);
    setPicked(null);
    clearError();
  }

  // Android's back button closes the futsal first, instead of leaving the app.
  useFocusEffect(
    useCallback(() => {
      if (!venueId) return;
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        setVenueId(null);
        return true;
      });
      return () => back.remove();
    }, [venueId]),
  );

  const header = open ? (
    <View style={styles.titleRow}>
      <View style={styles.grow}>
        <Txt variant="title" numberOfLines={2}>{open.venue.name}</Txt>
        <Txt color={colors.muted}>
          {open.venue.address}{open.km !== null && `, ${formatDistance(open.km)}`}
        </Txt>
      </View>
      <SecondaryButton label="Back" onPress={() => show(null)} />
    </View>
  ) : (
    <Txt variant="title">When do you want to play?</Txt>
  );

  const body = (
    <>
      {open && <PhotoStrip photoIds={open.venue.photoIds} name={open.venue.name} />}
      <DateStrip dates={dates} selected={date} onSelect={chooseDate} />
      {!open && (!days.data || hours.length > 0) && (
        <HourStrip hours={hours} selected={hour} onSelect={setPickedHour} />
      )}
      {!open && !hasMap && <NearMe me={me} />}
      {me.problem && !open && <Txt>{me.problem}</Txt>}
      {error ? (
        <ErrorNote
          message={error}
          onRetry={() => {
            venues.reload();
            days.reload();
          }}
        />
      ) : !venues.data || (open && !days.data) ? (
        <Loading />
      ) : open ? (
        <OfferDetails
          key={`${open.venue.id}|${date}`}
          offer={open}
          date={date}
          choice={choice}
          onChoose={(c) => {
            setPicked({ courtId: c.courtId, startsAt: c.slot.startsAt });
            clearError();
          }}
        />
      ) : offers.length === 0 ? (
        <Txt>No futsals are listed yet. If you run one, add it from your account.</Txt>
      ) : (
        <>
          {days.data && nextDate && offers.every((o) => o.matches.length === 0) && (
            <View style={styles.full}>
              <Txt>No court is free {date === dates[0] ? 'for the rest of today' : `on ${formatDate(date)}`}.</Txt>
              <Button label={`See ${formatDate(nextDate)}`} onPress={() => chooseDate(nextDate)} />
            </View>
          )}
          <View>
            {offers.map((offer) => (
              <OfferRow key={offer.venue.id} offer={offer} hour={hour} onPress={() => show(offer.venue.id)} />
            ))}
          </View>
        </>
      )}
    </>
  );

  const footer = open && (choice || holdError) && (
    <View style={styles.footer}>
      {holdError && <ErrorNote message={holdError} />}
      {choice && (
        <View style={styles.choice}>
          <View style={styles.grow}>
            <Txt variant="heading">{formatTimeRange(choice.slot.startsAt, choice.slot.endsAt)}</Txt>
            <Txt variant="small" color={colors.muted}>
              {open.courts.find((c) => c.court.id === choice.courtId)?.court.name}, {formatRupees(choice.slot.pricePaisa)}
            </Txt>
          </View>
          <Button label={label} busy={holding} onPress={() => hold(choice.courtId, choice.slot.startsAt)} />
        </View>
      )}
    </View>
  );

  const map = hasMap && (
    <View style={styles.map}>
      <VenueMap
        offers={offers}
        selectedId={venueId}
        me={me.place}
        covered={wide ? 0 : snapHeights(height).middle}
        onSelect={show}
      />
      <View style={[styles.nearMe, { bottom: wide ? 16 : snapHeights(height).middle + 12 }]}><NearMe me={me} /></View>
    </View>
  );

  if (wide || !hasMap) {
    return (
      <View style={styles.columns}>
        <View style={hasMap ? styles.panel : styles.grow}>
          <ScrollView key={venueId} contentContainerStyle={styles.panelContent}>
            {header}
            {body}
          </ScrollView>
          {footer}
        </View>
        {map}
      </View>
    );
  }

  return (
    <View style={styles.grow} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      {/* The sheet's stops depend on the screen's height, so both wait until it's known. */}
      {height > 0 && (
        <>
          {map}
          <Sheet key={venueId} screen={height} snap={snap} onSnap={setSnap} header={header} footer={footer}>
            {body}
          </Sheet>
        </>
      )}
    </View>
  );
}

function NearMe({ me }: { me: ReturnType<typeof usePlace> }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy: me.finding }}
      disabled={me.finding}
      onPress={me.find}
      style={({ pressed }) => [styles.nearMeButton, pressed && styles.pressed]}>
      <View style={styles.dot} />
      <Txt variant="strong">{me.finding ? 'Finding you…' : 'Near me'}</Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  columns: { flex: 1, flexDirection: 'row' },
  panel: { width: 420, borderRightWidth: 1, borderRightColor: colors.line },
  panelContent: { padding: 20, gap: 16 },
  map: { flex: 1, minHeight: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  full: { gap: 12, alignItems: 'flex-start' },
  footer: {
    padding: 16,
    paddingVertical: 12,
    gap: 12,
    backgroundColor: colors.chalk,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nearMe: { position: 'absolute', left: 12 },
  nearMeButton: {
    minHeight: 44,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.chalk,
  },
  pressed: { opacity: 0.6 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 4, borderColor: colors.ink },
});
