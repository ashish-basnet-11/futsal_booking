import { useEffect, useEffectEvent, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/txt';
import { Button, ErrorNote, SecondaryButton, TextButton } from '@/components/ui';
import { acceptBooking, declineBooking, getRequests, type BookingRequest } from '@/lib/api';
import { formatDate, formatRupees, formatTime, formatTimeRange } from '@/lib/format';
import { colors, useWide } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

/** Players who want to pay at the futsal and are waiting for the owner. Shows nothing when nobody is. */
export function BookingRequests({ userId }: { userId: string }) {
  const [answering, setAnswering] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { data, error, reload } = useLoad(`requests|${userId}`, getRequests);

  // There are no notifications yet, so an open page looks for new requests by itself.
  const look = useEffectEvent(() => reload());
  useEffect(() => {
    const timer = setInterval(() => look(), 20_000);
    return () => clearInterval(timer);
  }, []);

  async function answer(action: () => Promise<void>) {
    setAnswering(true);
    setProblem(null);
    try {
      await action();
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setAnswering(false);
      reload();
    }
  }

  if (error && !data) return <ErrorNote message={error} onRetry={reload} />;
  if (!data || (data.length === 0 && !problem)) return null;
  return (
    <View style={styles.panel}>
      <Txt variant="title">{data.length === 1 ? '1 booking to answer' : `${data.length} bookings to answer`}</Txt>
      <Txt color={colors.muted}>These players want to pay at the futsal. If you don’t answer in time, the hour goes back on sale.</Txt>
      {problem && <ErrorNote message={problem} />}
      {data.map((request) => (
        <Request
          key={request.id}
          request={request}
          busy={answering}
          onAccept={() => answer(() => acceptBooking(request.id))}
          onDecline={() => answer(() => declineBooking(request.id))}
        />
      ))}
    </View>
  );
}

function Request(props: { request: BookingRequest; busy: boolean; onAccept: () => void; onDecline: () => void }) {
  const { request } = props;
  const wide = useWide();
  return (
    <View style={[styles.request, wide && styles.requestWide]}>
      <View style={wide && styles.cell}>
        <Txt variant="figure">{formatDate(request.startsAt)}, {formatTimeRange(request.startsAt, request.endsAt)}</Txt>
        <Txt>{request.courtName}, {request.venueName}</Txt>
        <Txt color={colors.muted}>{formatRupees(request.pricePaisa)}, answer by {formatTime(request.answerBy)}</Txt>
      </View>
      <View style={[styles.player, wide && styles.cell]}>
        <Txt variant="strong">{request.playerName}</Txt>
        {request.playerPhone && (
          <TextButton
            label={request.playerPhone}
            hint={`Call ${request.playerName} on ${request.playerPhone}`}
            onPress={() => void Linking.openURL(`tel:${request.playerPhone!.replace(/[^\d+]/g, '')}`)}
          />
        )}
      </View>
      <View style={styles.actions}>
        <Button label="Accept" busy={props.busy} onPress={props.onAccept} />
        <SecondaryButton label="Decline" busy={props.busy} onPress={props.onDecline} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 12, padding: 20, borderRadius: 6, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.chalk },
  request: { gap: 12, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line },
  requestWide: { flexDirection: 'row', alignItems: 'center', gap: 24 },
  cell: { flex: 1 },
  player: { alignItems: 'flex-start' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
