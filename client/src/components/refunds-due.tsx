import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Txt } from '@/components/txt';
import { ErrorNote, SecondaryButton } from '@/components/ui';
import { getRefundsDue, markRefunded, type RefundDue } from '@/lib/api';
import { formatDate, formatRupees } from '@/lib/format';
import { colors, useWide } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

/** Payments that arrived but couldn't be used. Shows nothing when there are none. */
export function RefundsDue() {
  const wide = useWide();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { data, error, reload } = useLoad('refunds', getRefundsDue);

  async function done(refund: RefundDue) {
    setBusy(true);
    setProblem(null);
    try {
      await markRefunded(refund.id);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
      reload();
    }
  }

  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (!data || (data.length === 0 && !problem)) return null;
  return (
    <View style={styles.panel}>
      <Txt variant="heading">Refunds to send</Txt>
      <Txt>These payments couldn’t be used, because the hour was gone, cancelled or already paid. Send the money back in Khalti or eSewa first, then mark it here.</Txt>
      {problem && <ErrorNote message={problem} />}
      {data.map((refund) => (
        <View key={refund.id} style={[styles.row, wide && styles.rowWide]}>
          <View style={wide && styles.cell}>
            <Txt variant="strong">{formatRupees(refund.amountPaisa)} to {refund.playerName}</Txt>
            <Txt>{refund.playerEmail}</Txt>
            <Txt color={colors.muted}>
              {refund.gateway === 'Esewa' ? 'eSewa' : 'Khalti'} payment {refund.gatewayTransactionId}, {formatDate(refund.paidAt)}, {refund.venueName}
            </Txt>
          </View>
          <View style={styles.action}>
            <SecondaryButton label="Money sent back" busy={busy} onPress={() => done(refund)} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 12, padding: 16, borderRadius: 6, backgroundColor: colors.dangerPage },
  row: { gap: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line },
  rowWide: { flexDirection: 'row', alignItems: 'center' },
  cell: { flex: 1 },
  action: { alignItems: 'flex-start' },
});
