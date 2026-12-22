import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PlaceSearch } from '@/components/place-search';
import { Txt } from '@/components/txt';
import type { FoundPlace } from '@/lib/api';
import type { Place } from '@/lib/futsals';
import { colors } from '@/lib/theme';

export type PlacePickerProps = {
  place: Place | null;
  onChange: (place: Place) => void;
  /** Also called when the place came from a search, with its name and address. */
  onFound?: (place: FoundPlace) => void;
  /** Set for owners, who may leave the pin to us. */
  optional?: boolean;
};

/** Phones can search, but don't have the map for small corrections yet. */
export function PlacePicker({ place, onChange, onFound, optional }: PlacePickerProps) {
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <View style={styles.picker}>
      <Txt variant="heading">Where is it?</Txt>
      <PlaceSearch
        onPick={(found) => {
          setPicked(found.name);
          onChange({ latitude: found.latitude, longitude: found.longitude });
          onFound?.(found);
        }}
      />
      <Txt color={colors.muted}>
        {picked
          ? `The pin is at ${picked}. You can move it on the website.`
          : place
            ? 'The pin is on the map. Search to move it.'
            : optional
              ? 'Can’t find it? Leave this out, and we’ll place the pin when we check your futsal.'
              : 'Search to place the pin.'}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({ picker: { gap: 12 } });
