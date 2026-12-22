import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { RequireLogin } from '@/components/require-login';
import { TimeStepper } from '@/components/time-stepper';
import { Txt } from '@/components/txt';
import { Button, ErrorNote, Field, Loading, Page, SecondaryButton, columns } from '@/components/ui';
import {
  WEEKDAYS,
  addCourt,
  getOwnedVenues,
  updateCourt,
  type OwnedCourt,
  type OwnedVenue,
  type PricingRule,
  type Weekday,
} from '@/lib/api';
import { parseRupees } from '@/lib/format';
import { colors, sticky, useWide } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

/** Adds a court to the futsal given as `?venueId=`, or edits the court given as `?id=`. */
export default function CourtFormScreen() {
  const wide = useWide();
  const { id, venueId } = useLocalSearchParams<{ id?: string; venueId?: string }>();
  return (
    <Page narrow={!wide}>
      <Txt variant="display">{id ? 'Edit court' : 'Add a court'}</Txt>
      <RequireLogin reason="Log in to manage your courts.">
        {(user) => <LoadCourt key={id ?? venueId} id={id} venueId={venueId} userId={user.id} />}
      </RequireLogin>
    </Page>
  );
}

function LoadCourt({ id, venueId, userId }: { id?: string; venueId?: string; userId: string }) {
  const { data, error, reload } = useLoad(`owned|${userId}`, getOwnedVenues);
  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const venue = data.find((v) => (id ? v.courts.some((c) => c.id === id) : v.id === venueId));
  if (!venue) return <ErrorNote message="Court not found." />;
  return <CourtForm venue={venue} court={venue.courts.find((c) => c.id === id)} />;
}

// Prices stay as typed text until saving, so the field can be empty while editing.
type RuleDraft = { key: number; day: Weekday | null; startsAt: string; endsAt: string; price: string };

let nextKey = 0;
const toDraft = (rule: PricingRule): RuleDraft => ({
  key: nextKey++,
  day: rule.day,
  startsAt: rule.startsAt,
  endsAt: rule.endsAt,
  price: String(rule.pricePaisa / 100),
});

function CourtForm({ venue, court }: { venue: OwnedVenue; court?: OwnedCourt }) {
  const router = useRouter();
  const wide = useWide();
  const [name, setName] = useState(court?.name ?? '');
  const [price, setPrice] = useState(court ? String(court.basePricePaisa / 100) : '');
  const [rules, setRules] = useState(() => (court?.pricingRules ?? []).map(toDraft));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = (key: number, update: Partial<RuleDraft>) =>
    setRules((all) => all.map((rule) => (rule.key === key ? { ...rule, ...update } : rule)));

  async function save() {
    const basePricePaisa = parseRupees(price);
    if (basePricePaisa === null) return setError('Enter the standard price in whole rupees.');
    const pricingRules: PricingRule[] = [];
    for (const { day, startsAt, endsAt, price } of rules) {
      const pricePaisa = parseRupees(price);
      if (pricePaisa === null) return setError('Enter every special price in whole rupees.');
      pricingRules.push({ day, startsAt, endsAt, pricePaisa });
    }

    setSaving(true);
    setError(null);
    try {
      const details = { name, basePricePaisa, pricingRules };
      if (court) await updateCourt(court.id, details);
      else await addCourt(venue.id, details);
      router.dismissTo('/owner');
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  const finish = (
    <>
      {error && <ErrorNote message={error} />}
      <Button label={saving ? 'Saving…' : court ? 'Save changes' : 'Add court'} busy={saving} onPress={save} />
      {court && <Txt color={colors.muted}>Bookings already made keep the price they were booked at.</Txt>}
    </>
  );

  return (
    <View style={[styles.form, wide && columns.row]}>
      <View style={[styles.form, wide && [columns.side, sticky]]}>
        <Txt color={colors.muted}>{venue.name}</Txt>
        <Field label="Court name" value={name} onChangeText={setName} maxLength={100} />
        <Field label="Standard price for an hour (Rs)" value={price} onChangeText={setPrice} inputMode="numeric" maxLength={8} />
        {wide && finish}
      </View>

      <View style={[styles.form, wide && columns.main]}>
        <View style={!wide && styles.rulesIntro}>
          <Txt variant="heading">Special prices</Txt>
          <Txt color={colors.muted}>
            For evenings or Saturdays, for example. A price for one day wins over a price for every day.
          </Txt>
        </View>

        {rules.map((rule, i) => (
          <View key={rule.key} style={styles.rule}>
            <View style={styles.days}>
              {([null, ...WEEKDAYS] as const).map((day) => {
                const active = rule.day === day;
                return (
                  <Pressable
                    key={day ?? 'all'}
                    accessibilityRole="button"
                    accessibilityLabel={`Special price ${i + 1}: ${day ?? 'every day'}`}
                    accessibilityState={{ selected: active }}
                    aria-pressed={active}
                    onPress={() => change(rule.key, { day })}
                    style={[styles.day, active && styles.dayActive]}>
                    <Txt variant="small" color={active ? colors.chalk : colors.ink}>{day?.slice(0, 3) ?? 'Every day'}</Txt>
                  </Pressable>
                );
              })}
            </View>
            <View style={[styles.times, wide && styles.line]}>
              <TimeStepper label="From" value={rule.startsAt} onChange={(startsAt) => change(rule.key, { startsAt })} />
              <TimeStepper label="Until" value={rule.endsAt} onChange={(endsAt) => change(rule.key, { endsAt })} />
              <View style={wide ? styles.price : styles.fullLine}>
                <Field
                  label="Price for an hour (Rs)"
                  value={rule.price}
                  onChangeText={(price) => change(rule.key, { price })}
                  inputMode="numeric"
                  maxLength={8}
                />
              </View>
              <View style={[!wide && styles.fullLine, styles.start]}>
                <SecondaryButton label="Remove" onPress={() => setRules((all) => all.filter((r) => r.key !== rule.key))} />
              </View>
            </View>
          </View>
        ))}

        <View style={styles.start}>
          <SecondaryButton
            label="Add a special price"
            onPress={() =>
              setRules((all) => [
                ...all,
                { key: nextKey++, day: null, startsAt: '17:00:00', endsAt: venue.closesAt, price: '' },
              ])
            }
          />
        </View>

      </View>
      {!wide && finish}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 20 },
  rulesIntro: { gap: 4, marginTop: 8 },
  rule: {
    gap: 14,
    padding: 14,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.chalk,
  },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  day: {
    minHeight: 44,
    minWidth: 48,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  line: { alignItems: 'flex-end' },
  fullLine: { width: '100%' },
  price: { flexGrow: 1, flexBasis: 150 },
  start: { alignItems: 'flex-start' },
});
