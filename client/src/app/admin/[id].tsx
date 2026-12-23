import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { PhotoGrid, PhotoStrip } from '@/components/photos';
import { PlacePicker } from '@/components/place-picker';
import { RequireAdmin } from '@/components/require-admin';
import { Txt } from '@/components/txt';
import { Button, ErrorNote, Field, Loading, Page, SecondaryButton, columns } from '@/components/ui';
import { getVenueForReview, placePin, removePhotoAsAdmin, reviewVenue, type VenueForReview, type VenueStatus } from '@/lib/api';
import { formatDate, formatRupees, formatTime } from '@/lib/format';
import { placeOf, type Place } from '@/lib/futsals';
import { colors, sticky, useWide } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

export default function ReviewScreen() {
  const wide = useWide();
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Page narrow={!wide}>
      <RequireAdmin>
        <LoadVenue key={id} id={id} />
      </RequireAdmin>
    </Page>
  );
}

function LoadVenue({ id }: { id: string }) {
  const { data, error, reload } = useLoad(`review|${id}`, (signal) => getVenueForReview(id, signal));
  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return <Review venue={data} onChanged={reload} />;
}

const STATUS: Record<VenueStatus, string> = {
  Pending: 'Waiting for your decision',
  Approved: 'Approved, players can book it',
  Rejected: 'Rejected, hidden from players',
  Suspended: 'Suspended, no new bookings',
};

const DONE: Record<VenueStatus, string> = {
  Pending: 'Sent back for review',
  Approved: 'Approved',
  Rejected: 'Rejected',
  Suspended: 'Suspended',
};

function Review({ venue, onChanged }: { venue: VenueForReview; onChanged: () => void }) {
  const router = useRouter();
  const wide = useWide();
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pinned = venue.latitude !== null;
  const [editingPin, setEditingPin] = useState(false);

  async function decide(decision: VenueStatus) {
    setSaving(true);
    setError(null);
    try {
      await reviewVenue(venue.id, { decision, note, reason, revision: venue.revision });
      router.dismissTo('/admin');
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
      onChanged(); // The details may have changed, so show the latest. What was typed stays.
    }
  }

  const decision = (
    <View style={[styles.section, wide && styles.panel]}>
      <Txt variant="heading">Your decision</Txt>
      <Txt>
        Visit it, or call the number on its sign or public page and ask for the owner. The number above came from
        whoever filled in the form, so on its own it proves nothing.
      </Txt>
      <Field label="How you checked it (only admins see this)" value={note} onChangeText={setNote} multiline maxLength={1000} />
      {(venue.status === 'Pending' || venue.status === 'Approved') && (
        <Field
          label={venue.status === 'Pending' ? 'If you reject it, the reason for the owner' : 'The reason for the owner'}
          value={reason}
          onChangeText={setReason}
          multiline
          maxLength={1000}
        />
      )}
      {error && <ErrorNote message={error} />}
      <View style={styles.actions}>
        {venue.status !== 'Approved' && <Button label="Approve" busy={saving} onPress={() => decide('Approved')} />}
        {venue.status === 'Pending' && <SecondaryButton label="Reject" busy={saving} onPress={() => decide('Rejected')} />}
        {venue.status === 'Approved' && <SecondaryButton label="Suspend" busy={saving} onPress={() => decide('Suspended')} />}
      </View>
    </View>
  );

  return (
    <View style={wide && columns.row}>
      <View style={[styles.facts, wide && columns.main]}>
        <View>
          <Txt variant="display">{venue.name}</Txt>
          <Txt variant="strong" color={venue.status === 'Approved' ? colors.turf : colors.muted}>{STATUS[venue.status]}</Txt>
        </View>

        {venue.similar.length > 0 && (
          <View style={styles.warning}>
            <Txt variant="heading">Might already be listed</Txt>
            {venue.similar.map((other) => (
              <Txt key={other.id}>
                {other.name}, {other.address}, listed by {other.ownerName}.{' '}
                {[other.sameName && 'Same name.', other.metres !== null && other.metres <= 150 && `${other.metres} m from this pin.`]
                  .filter(Boolean)
                  .join(' ')}
              </Txt>
            ))}
          </View>
        )}

        <View>
          <Detail label="Address">{venue.address}</Detail>
          <Detail label="Phone they gave">{venue.contactPhone ?? 'None'}</Detail>
          <Detail label="Listed by">
            {venue.owner.name}, {venue.owner.email}, joined {formatDate(venue.owner.createdAt)}
          </Detail>
          <Detail label="Open">{formatTime(venue.opensAt)} to {formatTime(venue.closesAt)}</Detail>
          <Detail label="Courts">
            {venue.courts.length === 0
              ? 'None yet'
              : venue.courts.map((c) => `${c.name} (${formatRupees(c.basePricePaisa)})`).join(', ')}
          </Detail>
        </View>

        <Photos venue={venue} onChanged={onChanged} />

        <View style={styles.actions}>
          {pinned ? (
            <SecondaryButton
              label="Open the pin in Google Maps"
              onPress={() => open(`https://www.google.com/maps/search/?api=1&query=${venue.latitude},${venue.longitude}`)}
            />
          ) : (
            <Txt>There’s no pin yet. Place it before you approve the futsal.</Txt>
          )}
          {!editingPin && <SecondaryButton label={pinned ? 'Move the pin' : 'Place the pin'} onPress={() => setEditingPin(true)} />}
          <SecondaryButton
            label="Search for it online"
            onPress={() => open(`https://www.google.com/search?q=${encodeURIComponent(`${venue.name} ${venue.address}`)}`)}
          />
        </View>

        {editingPin && (
          <PinEditor
            venue={venue}
            onClose={() => setEditingPin(false)}
            onChanged={onChanged}
          />
        )}

        {!wide && decision}

        {venue.history.length > 0 && (
          <View style={styles.section}>
            <Txt variant="heading">Earlier decisions</Txt>
            {venue.history.map((past) => (
              <View key={past.id}>
                <Txt variant="strong">
                  {DONE[past.decision]} by {past.reviewerName}, {formatDate(past.createdAt)}
                </Txt>
                <Txt color={colors.muted}>{past.name}, {past.address}</Txt>
                {past.reason && <Txt>Told the owner: {past.reason}</Txt>}
                {past.note && <Txt>Checked: {past.note}</Txt>}
              </View>
            ))}
          </View>
        )}
      </View>
      {wide && <View style={[styles.side, sticky]}>{decision}</View>}
    </View>
  );
}

/** Shown like players see them, until the admin wants to take one down. */
function Photos({ venue, onChanged }: { venue: VenueForReview; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove(id: string) {
    setBusy(true);
    setError(null);
    try {
      await removePhotoAsAdmin(id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  if (venue.photoIds.length === 0) return <Txt color={colors.muted}>No photos yet.</Txt>;
  return (
    <View style={styles.photos}>
      {editing ? (
        <PhotoGrid photoIds={venue.photoIds} busy={busy} onRemove={remove} />
      ) : (
        <PhotoStrip photoIds={venue.photoIds} name={venue.name} />
      )}
      {error && <ErrorNote message={error} />}
      <View style={styles.actions}>
        <SecondaryButton label={editing ? 'Done' : 'Remove a photo'} onPress={() => setEditing(!editing)} />
      </View>
    </View>
  );
}

function PinEditor({ venue, onClose, onChanged }: { venue: VenueForReview; onClose: () => void; onChanged: () => void }) {
  const [place, setPlace] = useState<Place | null>(() => placeOf(venue));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!place) return setError('Search or drag the map to place the pin first.');
    setSaving(true);
    setError(null);
    try {
      await placePin(venue.id, { ...place, revision: venue.revision });
      onChanged();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
      onChanged();
    }
  }

  return (
    <View style={styles.section}>
      <PlacePicker place={place} onChange={setPlace} />
      {error && <ErrorNote message={error} />}
      <View style={styles.actions}>
        <Button label={saving ? 'Saving…' : 'Save pin'} busy={saving} onPress={save} />
        <SecondaryButton label="Cancel" onPress={onClose} />
      </View>
    </View>
  );
}

const open = (url: string) => void Linking.openURL(url);

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.detail}>
      <Txt color={colors.muted} style={styles.label}>{label}</Txt>
      <Txt style={styles.value}>{children}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  facts: { gap: 20 },
  photos: { gap: 12 },
  side: { width: 400 },
  panel: { padding: 20, borderWidth: 1, borderColor: colors.line, borderRadius: 6, backgroundColor: colors.chalk },
  warning: { gap: 4, padding: 16, borderRadius: 6, backgroundColor: colors.dangerPage },
  detail: { flexDirection: 'row', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line },
  label: { width: 120 },
  value: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  section: { gap: 16, paddingTop: 20, borderTopWidth: 1, borderTopColor: colors.line },
});
