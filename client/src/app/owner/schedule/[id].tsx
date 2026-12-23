import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Calendar } from '@/components/calendar';
import { OwnerDay } from '@/components/owner-day';
import { RequireLogin } from '@/components/require-login';
import { Txt } from '@/components/txt';
import { Button, ErrorNote, Field, Loading, Page, SecondaryButton, columns } from '@/components/ui';
import { acceptBooking, blockHours, declineBooking, getSchedule, openHour, type CourtSchedule, type FreeSlot, type User } from '@/lib/api';
import { formatDate, formatRupees, upcomingDates } from '@/lib/format';
import { useSession } from '@/lib/session';
import { colors, sticky, useWide } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

export default function ScheduleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  // Not inside RequireLogin, because the bar for blocking stays below the scrolling page.
  if (user) return <Schedule key={`${user.id}|${id}`} venueId={id} user={user} />;
  return (
    <Page>
      <RequireLogin reason="Log in to see your futsal's bookings.">{() => null}</RequireLogin>
    </Page>
  );
}

const keyOf = (courtId: string, slot: FreeSlot) => `${courtId}|${slot.startsAt}`;

function Schedule({ venueId, user }: { venueId: string; user: User }) {
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const [dates] = useState(() => upcomingDates(31));
  const [date, setDate] = useState(dates[0]);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { data: courts, error, reload } = useLoad(`schedule|${user.id}|${venueId}|${date}`, (signal) =>
    getSchedule(venueId, date, signal),
  );

  // Worked out from what is still free, so an hour that was just taken drops out by itself.
  const free = (courts ?? []).flatMap((court) => court.freeSlots.map((slot) => ({ courtId: court.id, slot })));
  const chosen = free.filter(({ courtId, slot }) => picked.has(keyOf(courtId, slot)));
  const count = `${chosen.length} ${chosen.length === 1 ? 'hour' : 'hours'}`;

  function clear() {
    setPicked(new Set());
    setNote('');
    setProblem(null);
  }

  function toggle(courtId: string, slots: FreeSlot[], on: boolean) {
    setProblem(null);
    setPicked((before) => {
      const next = new Set(before);
      for (const slot of slots) {
        if (on) next.add(keyOf(courtId, slot));
        else next.delete(keyOf(courtId, slot));
      }
      return next;
    });
  }

  async function change(action: () => Promise<void>, done?: () => void) {
    setSaving(true);
    setProblem(null);
    try {
      await action();
      done?.();
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setSaving(false);
      reload();
    }
  }

  const block = () =>
    change(() => blockHours(venueId, chosen.map(({ courtId, slot }) => ({ courtId, startsAt: slot.startsAt })), note), clear);

  const panel = (
    <>
      {problem && <ErrorNote message={problem} />}
      {chosen.length > 0 && (
        <>
          <Field
            label="Who is it for? (only you see this)"
            value={note}
            onChangeText={setNote}
            placeholder="Name or phone number"
            placeholderTextColor={colors.muted}
            maxLength={100}
            onSubmitEditing={block}
          />
          <View style={styles.actions}>
            <Button label={saving ? 'Blocking…' : `Block ${count}`} busy={saving} onPress={block} />
            <SecondaryButton label="Cancel" busy={saving} onPress={clear} />
          </View>
        </>
      )}
    </>
  );
  const hasPanel = problem !== null || chosen.length > 0;

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.screen}>
      <Page>
        <View style={[styles.day, wide && columns.row]}>
          <View style={[styles.day, wide && [columns.side, sticky]]}>
            <View>
              <Txt variant="display">{date === dates[0] ? 'Today' : formatDate(date)}</Txt>
              <Txt color={colors.muted}>{courts ? daySummary(courts) : ' '}</Txt>
            </View>
            <Calendar
              dates={dates}
              selected={date}
              onSelect={(next) => {
                setDate(next);
                clear();
              }}
            />
            {wide && hasPanel && panel}
            {!hasPanel && free.length > 0 && (
              <Txt color={colors.muted}>Sold an hour by phone, or closing early? Choose it to block it.</Txt>
            )}
          </View>
          <View style={wide && columns.main}>
            {error ? (
              <ErrorNote message={error} onRetry={reload} />
            ) : !courts ? (
              <Loading />
            ) : courts.length === 0 ? (
              <Txt>Add a court to start taking bookings.</Txt>
            ) : (
              <View style={[styles.courts, wide && styles.courtsWide]}>
                {courts.map((court) => {
                  const all = court.freeSlots.every((slot) => picked.has(keyOf(court.id, slot)));
                  return (
                    <View key={court.id} style={[styles.court, wide && styles.half]}>
                      <View style={styles.title}>
                        <Txt variant="heading">{court.name}</Txt>
                        {court.freeSlots.length > 0 && (
                          <SecondaryButton
                            label={all ? 'Choose none' : 'Choose all free'}
                            busy={saving}
                            onPress={() => toggle(court.id, court.freeSlots, !all)}
                          />
                        )}
                      </View>
                      {court.bookings.length + court.freeSlots.length === 0 ? (
                        <Txt color={colors.muted}>No bookings, and no hours left.</Txt>
                      ) : (
                        <OwnerDay
                          court={court}
                          disabled={saving}
                          isChosen={(slot) => picked.has(keyOf(court.id, slot))}
                          onToggle={(slot) => toggle(court.id, [slot], !picked.has(keyOf(court.id, slot)))}
                          onOpen={(booking) => change(() => openHour(booking.id))}
                          onAccept={(booking) => change(() => acceptBooking(booking.id))}
                          onDecline={(booking) => change(() => declineBooking(booking.id))}
                        />
                      )}
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </View>
      </Page>
      {!wide && hasPanel && <View style={[styles.bar, { paddingBottom: 12 + insets.bottom }]}>{panel}</View>}
    </KeyboardAvoidingView>
  );
}

/** Only confirmed bookings count as income, because a hold can still run out. */
function daySummary(courts: CourtSchedule[]) {
  const all = courts.flatMap((c) => c.bookings);
  const confirmed = all.filter((b) => b.status === 'Confirmed');
  const blocked = all.filter((b) => b.status === 'Blocked').length;
  const total = confirmed.reduce((sum, b) => sum + b.pricePaisa, 0);
  const booked =
    confirmed.length === 0
      ? 'No confirmed bookings'
      : `${confirmed.length} confirmed ${confirmed.length === 1 ? 'booking' : 'bookings'}, ${formatRupees(total)}`;
  return blocked === 0 ? booked : `${booked}, ${blocked} ${blocked === 1 ? 'hour' : 'hours'} blocked`;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  day: { gap: 20 },
  courts: { gap: 28 },
  courtsWide: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', columnGap: 32 },
  court: { gap: 10 },
  half: { flexGrow: 1, flexBasis: 280 },
  title: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 46 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  bar: {
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: colors.chalk,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
});
