import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { RefundsDue } from '@/components/refunds-due';
import { RequireAdmin } from '@/components/require-admin';
import { Txt } from '@/components/txt';
import { ErrorNote, Loading, Page } from '@/components/ui';
import { getVenuesToReview, type VenueStatus } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { colors, useWide } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

const LISTS: { status: VenueStatus; label: string; empty: string }[] = [
  { status: 'Pending', label: 'Waiting', empty: 'No futsals are waiting for you.' },
  { status: 'Approved', label: 'Approved', empty: 'No futsals are approved yet.' },
  { status: 'Rejected', label: 'Rejected', empty: 'No futsals are rejected.' },
  { status: 'Suspended', label: 'Suspended', empty: 'No futsals are suspended.' },
];

export default function ReviewListScreen() {
  const wide = useWide();
  return (
    <Page narrow={!wide}>
      <Txt variant="display">Review futsals</Txt>
      <RequireAdmin>
        <RefundsDue />
        <ReviewList />
      </RequireAdmin>
    </Page>
  );
}

function ReviewList() {
  const wide = useWide();
  const [list, setList] = useState(LISTS[0]);
  const { data, error, reload } = useLoad(`review|${list.status}`, (signal) => getVenuesToReview(list.status, signal));
  return (
    <>
      <View style={styles.lists}>
        {LISTS.map((option) => {
          const active = option === list;
          return (
            <Pressable
              key={option.status}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              aria-pressed={active}
              onPress={() => setList(option)}
              style={[styles.list, active && styles.active]}>
              <Txt variant="strong" color={active ? colors.chalk : colors.ink}>{option.label}</Txt>
            </Pressable>
          );
        })}
      </View>
      {error ? (
        <ErrorNote message={error} onRetry={reload} />
      ) : !data ? (
        <Loading />
      ) : data.length === 0 ? (
        <Txt>{list.empty}</Txt>
      ) : (
        <View>
          {data.map((venue) => (
            <Link key={venue.id} href={{ pathname: '/admin/[id]', params: { id: venue.id } }} asChild>
              <Pressable style={StyleSheet.flatten([styles.row, wide && styles.rowWide])}>
                <Txt variant="figure" style={wide && styles.cell}>{venue.name}</Txt>
                <Txt color={colors.muted} style={wide && styles.cell}>{venue.address}</Txt>
                <Txt variant="small" color={colors.muted} style={wide && styles.cell}>
                  Sent by {venue.ownerName} on {formatDate(venue.submittedAt)}
                </Txt>
              </Pressable>
            </Link>
          ))}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  lists: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  list: {
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.chalk,
  },
  active: { backgroundColor: colors.ink, borderColor: colors.ink },
  rowWide: { flexDirection: 'row', alignItems: 'center', gap: 24 },
  cell: { flex: 1 },
  row: { paddingVertical: 14, borderTopWidth: 1, borderTopColor: colors.line },
});
