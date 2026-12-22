import maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { StyleSheet, View } from 'react-native';

import { Txt } from '@/components/txt';
import type { VenueMapProps } from '@/components/venue-map';
import { formatRupees } from '@/lib/format';
import type { Offer, Place } from '@/lib/futsals';
import { createMap } from '@/lib/map.web';
import { colors, useWide } from '@/lib/theme';

export const hasMap = true;

const lngLat = (p: Place): [number, number] => [p.longitude, p.latitude];

export function VenueMap({ offers, selectedId, me, covered, onSelect }: VenueMapProps) {
  const wide = useWide();
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const [failed, setFailed] = useState(false);
  const framed = useRef<maplibregl.Map>(null);
  const pinned = offers.filter((o) => o.place);
  const selected = pinned.find((o) => o.venue.id === selectedId)?.place;

  useEffect(() => {
    const created = createMap(container.current!, {});
    if (!created) return setFailed(true);
    setMap(created);
    return () => {
      created.remove();
      setMap(null);
    };
  }, []);

  useEffect(() => {
    if (!map) return;
    const credits = new maplibregl.AttributionControl({ compact: !wide });
    map.addControl(credits, wide ? 'bottom-right' : 'top-left');
    const zoom = new maplibregl.NavigationControl({ showCompass: false });
    if (wide) map.addControl(zoom, 'bottom-right');
    return () => {
      if (map.hasControl(credits)) map.removeControl(credits);
      if (map.hasControl(zoom)) map.removeControl(zoom);
    };
  }, [map, wide]);

  // Starts with every futsal in view. After that the map only moves when the player does something.
  useEffect(() => {
    if (!map || framed.current === map || pinned.length === 0) return;
    framed.current = map;
    const bounds = new maplibregl.LngLatBounds();
    for (const { place } of pinned) bounds.extend(lngLat(place!));
    const padding = { top: 92, left: 44, right: 44, bottom: covered + (wide ? 24 : 64) };
    // On a very small screen the pins would pile up, so stay closer and leave some outside.
    const zoom = Math.max(map.cameraForBounds(bounds, { padding, maxZoom: 14 })?.zoom ?? 0, 10);
    map.easeTo({ center: bounds.getCenter(), zoom, offset: [0, (padding.top - padding.bottom) / 2], animate: false });
  }, [map, pinned, covered, wide]);

  useEffect(() => {
    if (map && selected) {
      map.easeTo({ center: lngLat(selected), zoom: Math.max(map.getZoom(), 13.5), offset: [0, -covered / 2] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dragging the sheet shouldn't move the map
  }, [map, selected?.latitude, selected?.longitude]);

  useEffect(() => {
    if (map && me) map.easeTo({ center: lngLat(me), zoom: 14, offset: [0, -covered / 2] });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
  }, [map, me]);

  return (
    <View style={styles.fill}>
      <div ref={container} style={{ position: 'absolute', inset: 0 }} />
      {failed && (
        <View style={styles.failed}>
          <Txt>This browser can’t show the map. You can still book from the list.</Txt>
        </View>
      )}
      {map &&
        pinned.map((offer) => (
          <Marker key={offer.venue.id} map={map} at={offer.place!} raised={offer.venue.id === selectedId}>
            <Pin offer={offer} selected={offer.venue.id === selectedId} onPress={() => onSelect(offer.venue.id)} />
          </Marker>
        ))}
      {map && me && (
        <Marker map={map} at={me} centred>
          <View accessibilityLabel="You are here" style={styles.me} />
        </Marker>
      )}
    </View>
  );
}

/** Keeps React content at a place on the map. */
function Marker(props: { map: maplibregl.Map; at: Place; centred?: boolean; raised?: boolean; children: React.ReactNode }) {
  const { map, centred, raised } = props;
  const { latitude, longitude } = props.at;
  const [element] = useState(() => document.createElement('div'));

  useEffect(() => {
    const marker = new maplibregl.Marker({ element, anchor: centred ? 'center' : 'bottom' })
      .setLngLat([longitude, latitude])
      .addTo(map);
    return () => void marker.remove();
  }, [map, element, centred, latitude, longitude]);

  useEffect(() => {
    element.style.setProperty('z-index', raised ? '2' : centred ? '0' : '1');
  }, [element, raised, centred]);

  return createPortal(props.children, element);
}

function Pin({ offer, selected, onPress }: { offer: Offer; selected: boolean; onPress: () => void }) {
  const cheapest = offer.matches[0]?.slot.pricePaisa;
  const label = !offer.ready ? '…' : cheapest === undefined ? 'Full' : formatRupees(cheapest);
  const background = selected ? colors.bib : cheapest === undefined ? colors.worn : colors.turf;
  const text = selected || cheapest === undefined ? colors.ink : colors.chalk;
  return (
    // A real button, so the pins can be reached and pressed from a keyboard.
    <button
      type="button"
      aria-label={`${offer.venue.name}, ${label}`}
      aria-pressed={selected}
      onClick={onPress}
      style={{ all: 'unset', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', outline: 'revert' }}>
      <View style={[styles.tag, { backgroundColor: background }]}>
        <Txt variant="figure" color={text} style={styles.price}>{label}</Txt>
      </View>
      <View style={[styles.stem, { backgroundColor: background }]} />
      <View style={[styles.foot, { borderColor: background }]} />
    </button>
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', inset: 0 },
  failed: { position: 'absolute', top: 0, left: 0, right: 0, padding: 24 },
  tag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, borderWidth: 2, borderColor: colors.chalk },
  price: { fontSize: 19, lineHeight: 22 },
  stem: { width: 3, height: 7 },
  foot: { width: 11, height: 11, borderRadius: 6, borderWidth: 3, backgroundColor: colors.chalk },
  me: { width: 20, height: 20, borderRadius: 10, borderWidth: 4, borderColor: colors.chalk, backgroundColor: colors.ink },
});
