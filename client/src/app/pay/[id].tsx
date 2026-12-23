import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { AppState, Linking, Platform, StyleSheet, View } from 'react-native';

import { RequireLogin } from '@/components/require-login';
import { Status } from '@/components/status';
import { Txt } from '@/components/txt';
import { Button, columns, ErrorNote, Field, Loading, Page, SecondaryButton } from '@/components/ui';
import {
  askToPayAtFutsal,
  checkPayment,
  getGateways,
  getMyBookings,
  startPayment,
  type Booking,
  type Gateway,
  type User,
} from '@/lib/api';
import { hasDirections, openDirections } from '@/lib/directions';
import { formatCountdown, formatDate, formatRupees, formatTime, formatTimeRange } from '@/lib/format';
import { useSession } from '@/lib/session';
import { colors, useWide } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

const NAMES: Record<Gateway, string> = { Khalti: 'Khalti', Esewa: 'eSewa' };

/** Where a held hour gets booked. Gateways send the player back here with `?payment=`. */
export default function PayScreen() {
  const wide = useWide();
  const { id, payment } = useLocalSearchParams<{ id: string; payment?: string }>();
  return (
    <Page narrow={!wide}>
      <RequireLogin reason="Log in to finish your booking.">
        {(user) => <LoadBooking key={`${user.id}|${id}`} id={id} payment={payment} user={user} />}
      </RequireLogin>
    </Page>
  );
}

function LoadBooking({ id, payment, user }: { id: string; payment?: string; user: User }) {
  // On phones the gateway opens in the browser, so the payment is remembered here instead of in the address.
  const [started, setStarted] = useState(payment);
  const { data, error, reload } = useLoad(`pay|${user.id}|${id}|${started}`, async (signal) => {
    const result = started ? await checkPayment(started, signal) : null;
    const [bookings, gateways] = await Promise.all([getMyBookings(signal), getGateways(signal)]);
    return { booking: bookings.find((b) => b.id === id), gateways, payment: result?.status };
  });

  const look = useEffectEvent(() => reload());
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const back = AppState.addEventListener('change', (state) => state === 'active' && look());
    return () => back.remove();
  }, []);

  // The answer can take a moment, and so can the owner's.
  const waiting = data?.booking?.status === 'Held' && (data.payment === 'Initiated' || data.booking.payAtVenue);
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => look(), 10_000);
    return () => clearInterval(timer);
  }, [waiting]);

  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  if (!data.booking) return <ErrorNote message="Booking not found." />;
  return (
    <Checkout
      booking={data.booking}
      gateways={data.gateways.gateways}
      test={data.gateways.test}
      payment={data.payment}
      onStarted={setStarted}
      onChanged={reload}
    />
  );
}

type CheckoutProps = {
  booking: Booking;
  gateways: Gateway[];
  test: boolean;
  payment?: string;
  onStarted: (payment: string) => void;
  onChanged: () => void;
};

function Checkout({ booking, gateways, test, payment, onStarted, onChanged }: CheckoutProps) {
  const router = useRouter();
  const wide = useWide();
  const [now, setNow] = useState(() => Date.now());
  const left = booking.status === 'Held' ? Date.parse(booking.holdExpiresAt!) - now : 0;
  const held = left > 0;

  useEffect(() => {
    if (!held) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [held]);

  const toBookings = () => router.dismissTo('/bookings');
  const summary = (
    <View style={styles.summary}>
      <Txt variant="title">{formatTimeRange(booking.startsAt, booking.endsAt)}</Txt>
      <Txt>{formatDate(booking.startsAt)}</Txt>
      <Txt>{booking.courtName}, {booking.venueName}</Txt>
      <Txt variant="figure">{formatRupees(booking.pricePaisa)}</Txt>
      {held && !booking.payAtVenue && (
        <View style={styles.start}><Status kind="held">Held for {formatCountdown(left)}</Status></View>
      )}
    </View>
  );

  const outcome = outcomeOf(booking, held);
  return (
    <>
      <Txt variant="display">{outcome?.title ?? 'Finish your booking'}</Txt>
      <View style={[styles.gap, wide && columns.row]}>
        <View style={wide && columns.side}>{summary}</View>
        <View style={[styles.gap, wide && columns.main]}>
          {payment === 'Initiated' && held && (
            <View accessibilityRole="alert" style={styles.note}>
              <Txt variant="strong">We haven’t seen your payment yet</Txt>
              <Txt>If you paid, wait here. It can take a minute. If you didn’t, choose how to pay.</Txt>
            </View>
          )}
          {booking.refundDue && booking.status === 'Confirmed' && (
            <View style={styles.note}>
              <Txt variant="strong">You paid twice</Txt>
              <Txt>Your booking is safe. We’ll refund the extra payment to the account you paid from.</Txt>
            </View>
          )}
          {payment === 'Failed' && held && <ErrorNote message="That payment didn’t go through, and nothing was charged. Try again or pay another way." />}
          {outcome && (
            <View style={styles.outcome}>
              <Txt>{outcome.text}</Txt>
              {outcome.again ? (
                <Button label="Choose another hour" onPress={() => router.dismissTo('/')} />
              ) : (
                <View style={styles.buttons}>
                  <Button label="See my bookings" onPress={toBookings} />
                  {hasDirections(booking) && <SecondaryButton label="Get directions" onPress={() => openDirections(booking)} />}
                </View>
              )}
            </View>
          )}
          {held && gateways.length > 0 && <PayOnline {...{ booking, gateways, test, onStarted, onChanged }} />}
          {held && !booking.payAtVenue && <PayAtFutsal booking={booking} onAsked={onChanged} />}
        </View>
      </View>
    </>
  );
}

/** What happened to the booking, or null while the player still has to choose how to pay. */
function outcomeOf(booking: Booking, held: boolean): { title: string; text: string; again?: boolean } | null {
  if (booking.refundDue && booking.status !== 'Confirmed') {
    return {
      title: 'Your money is coming back',
      text: 'Your payment arrived, but we couldn’t keep this hour for you. We’ll refund it to the account you paid from.',
      again: true,
    };
  }
  if (booking.status === 'Confirmed') {
    return booking.payAtVenue
      ? { title: 'You’re booked', text: `Pay ${formatRupees(booking.pricePaisa)} when you get to ${booking.venueName}.` }
      : { title: 'Paid and booked', text: `The hour is yours. Show this at ${booking.venueName} if they ask.` };
  }
  if (held) {
    return booking.payAtVenue
      ? {
          title: 'Waiting for the futsal',
          text: `${booking.venueName} has until ${formatTime(booking.holdExpiresAt!)} to accept. Nobody else can book this hour until then.`,
        }
      : null;
  }
  if (booking.status === 'Cancelled') return { title: 'Cancelled', text: 'You cancelled this hour, and others can book it.', again: true };
  if (booking.status === 'Declined') return { title: 'Declined', text: `${booking.venueName} can’t take this booking.`, again: true };
  return booking.payAtVenue
    ? { title: 'No answer in time', text: `${booking.venueName} didn’t answer, so the hour is free again.`, again: true }
    : { title: 'The hold ran out', text: 'Others can book this hour again.', again: true };
}

function PayOnline({ booking, gateways, test, onStarted, onChanged }: Omit<CheckoutProps, 'payment'>) {
  const [opening, setOpening] = useState<Gateway | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pay(gateway: Gateway) {
    setOpening(gateway);
    setError(null);
    try {
      const { id, url } = await startPayment(booking.id, gateway);
      if (Platform.OS === 'web') {
        window.location.assign(url);
        return; // The button stays busy until the browser has left.
      }
      await Linking.openURL(url);
      onStarted(id);
    } catch (e) {
      setError((e as Error).message);
      onChanged();
    }
    setOpening(null);
  }

  return (
    <View style={styles.choice}>
      <View>
        <Txt variant="heading">{booking.payAtVenue ? 'Or pay online now' : 'Pay online'}</Txt>
        <Txt color={colors.muted}>Your booking is confirmed straight away.</Txt>
        {test && <Txt color={colors.muted}>This is a test. No real money is taken.</Txt>}
      </View>
      {error && <ErrorNote message={error} />}
      <View style={styles.buttons}>
        {gateways.map((gateway) => {
          const Choice = booking.payAtVenue ? SecondaryButton : Button;
          return (
            <Choice
              key={gateway}
              label={opening === gateway ? `Opening ${NAMES[gateway]}…` : `Pay with ${NAMES[gateway]}`}
              busy={opening !== null}
              onPress={() => pay(gateway)}
            />
          );
        })}
      </View>
    </View>
  );
}

function PayAtFutsal({ booking, onAsked }: { booking: Booking; onAsked: () => void }) {
  const { user, refresh } = useSession();
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask() {
    setSending(true);
    setError(null);
    try {
      await askToPayAtFutsal(booking.id, phone);
      void refresh(); // So the number is filled in next time.
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
    onAsked();
  }

  return (
    <View style={styles.choice}>
      <View>
        <Txt variant="heading">Pay at the futsal</Txt>
        <Txt color={colors.muted}>The futsal has up to 2 hours to accept. We keep the hour for you until then.</Txt>
      </View>
      <View style={styles.phone}>
        <Field label="Your phone number" value={phone} onChangeText={setPhone} inputMode="tel" autoComplete="tel" maxLength={20} />
        <Txt variant="small" color={colors.muted}>The futsal sees your name and number, so they can call you.</Txt>
      </View>
      {error && <ErrorNote message={error} />}
      <View style={styles.buttons}>
        <SecondaryButton label={sending ? 'Asking…' : 'Ask to pay at the futsal'} busy={sending} onPress={ask} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 24 },
  summary: { gap: 4, padding: 20, borderRadius: 6, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.chalk },
  start: { alignItems: 'flex-start', marginTop: 8 },
  note: { gap: 4, padding: 16, borderRadius: 6, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.chalk },
  outcome: { gap: 16, alignItems: 'flex-start' },
  choice: { gap: 14, paddingTop: 20, borderTopWidth: 1, borderTopColor: colors.line },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  phone: { gap: 6, maxWidth: 360 },
});
