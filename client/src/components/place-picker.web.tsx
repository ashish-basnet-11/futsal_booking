import maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { PlacePickerProps } from '@/components/place-picker';
import { PlaceSearch } from '@/components/place-search';
import { Txt } from '@/components/txt';
import { SecondaryButton } from '@/components/ui';
import type { FoundPlace } from '@/lib/api';
import { createMap } from '@/lib/map.web';
import { colors, useWide } from '@/lib/theme';
import { usePlace } from '@/lib/use-place';

/** The pin stays in the middle and the map moves under it, so a finger never hides the spot. */
export function PlacePicker({ place, onChange, onFound, optional }: PlacePickerProps) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const [failed, setFailed] = useState(false);
  const [start] = useState(place);
  const [area, setArea] = useState<string | null>(null);
  const me = usePlace();
  const wide = useWide();

  useEffect(() => {
    const created = createMap(container.current!, {
      ...(start && { center: [start.longitude, start.latitude], zoom: 16 }),
      scrollZoom: false, // Otherwise scrolling down the form gets stuck on the map.
    });
    if (!created) return setFailed(true);
    created.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    created.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    setMap(created);
    return () => {
      created.remove();
      setMap(null);
    };
  }, [start]);

  useEffect(() => {
    if (!map) return;
    const from = map.getCenter();
    let placed = false;
    const moved = () => {
      const { lat, lng } = map.getCenter();
      // Zooming in to look around doesn't place the pin.
      placed ||= Math.abs(lat - from.lat) + Math.abs(lng - from.lng) > 1e-5;
      if (!placed) return;
      // Six decimals is about 10 cm.
      onChange({ latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) });
    };
    map.on('moveend', moved);
    return () => void map.off('moveend', moved);
  }, [map, onChange]);

  useEffect(() => {
    if (map && me.place) map.easeTo({ center: [me.place.longitude, me.place.latitude], zoom: 17 });
  }, [map, me.place]);

  function pick(found: FoundPlace) {
    onChange({ latitude: found.latitude, longitude: found.longitude });
    onFound?.(found);
    setArea(found.isVenue ? null : found.name);
    // Closer for a futsal than for an area, where the owner still has to find the spot.
    map?.jumpTo({ center: [found.longitude, found.latitude], zoom: found.isVenue ? 17 : 15.5 });
  }

  const here = <SecondaryButton label={me.finding ? 'Finding you…' : 'Use where I am now'} busy={me.finding} onPress={me.find} />;

  return (
    <View style={[styles.picker, wide && styles.pickerWide]}>
      <Txt variant="heading">Where is it?</Txt>
      <PlaceSearch onPick={pick} />
      <View style={wide && styles.hint}>
        <Txt color={colors.muted} style={wide && styles.hintText}>
          {failed
            ? 'This browser can’t show the map, but you can still search.'
            : area
              ? `This is only the middle of ${area}. Drag the map until the pin is on the entrance.`
              : `Drag the map until the pin is on the entrance.${optional ? ' Not sure? Leave it, and we’ll place the pin when we check the futsal.' : ''}`}
        </Txt>
        {wide && !failed && here}
      </View>
      {!failed && (
        <>
          <View style={[styles.frame, wide && styles.frameWide]}>
            <div ref={container} style={{ position: 'absolute', inset: 0 }} />
            <View style={[styles.pin, !place && styles.unset]}>
              <View style={styles.head} />
              <View style={styles.stem} />
            </View>
          </View>
          {!wide && here}
          {me.problem && <Txt>{me.problem}</Txt>}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { gap: 12 },
  pickerWide: { flexGrow: 1 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  hintText: { flex: 1 },
  frame: { height: 300, borderRadius: 6, overflow: 'hidden', borderWidth: 1, borderColor: colors.muted },
  frameWide: { height: 'auto', minHeight: 340, flexGrow: 1 },
  // The bottom of the stem is exactly the centre of the map.
  pin: { position: 'absolute', left: '50%', bottom: '50%', marginLeft: -13, width: 26, alignItems: 'center', pointerEvents: 'none' },
  unset: { opacity: 0.55 },
  head: { width: 26, height: 26, borderRadius: 13, borderWidth: 7, borderColor: colors.bib, backgroundColor: colors.ink },
  stem: { width: 3, height: 16, backgroundColor: colors.ink },
});
