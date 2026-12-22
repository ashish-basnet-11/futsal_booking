import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/txt';
import { ErrorNote, Field, SecondaryButton } from '@/components/ui';
import { findPlaces, type FoundPlace } from '@/lib/api';
import { colors } from '@/lib/theme';

/** Searches when asked rather than on every letter, because the free search service is for light use. */
export function PlaceSearch({ onPick }: { onPick: (place: FoundPlace) => void }) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<FoundPlace[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function search() {
    if (searching) return;
    setSearching(true);
    setError(null);
    setFound(null);
    try {
      setFound(await findPlaces(query));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSearching(false);
    }
  }

  return (
    <View style={styles.search}>
      <View style={styles.row}>
        <View style={styles.field}>
          <Field
            label="Search by name, area or landmark"
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={search}
            enterKeyHint="search"
            autoCorrect={false}
            maxLength={100}
          />
        </View>
        <SecondaryButton label={searching ? 'Searching…' : 'Search'} busy={searching} onPress={search} />
      </View>
      {error && <ErrorNote message={error} />}
      {found?.length === 0 && <Txt>Nothing found. Try the area or a landmark nearby, then drag the map.</Txt>}
      {found && found.length > 0 && (
        <View style={styles.results}>
          {found.map((place, i) => (
            <Pressable
              key={`${place.latitude},${place.longitude}`}
              accessibilityRole="button"
              onPress={() => {
                setFound(null);
                onPick(place);
              }}
              style={({ pressed }) => [styles.result, i > 0 && styles.divided, pressed && styles.pressed]}>
              <Txt variant="strong">{place.name}</Txt>
              {place.address !== '' && <Txt variant="small" color={colors.muted}>{place.address}</Txt>}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  search: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  field: { flex: 1, minWidth: 0 },
  results: { borderRadius: 6, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.chalk },
  result: { paddingHorizontal: 14, paddingVertical: 10 },
  divided: { borderTopWidth: 1, borderTopColor: colors.line },
  pressed: { opacity: 0.6 },
});
