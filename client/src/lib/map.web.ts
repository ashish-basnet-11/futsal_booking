import 'maplibre-gl/dist/maplibre-gl.css';

import maplibregl from 'maplibre-gl';

import { colors } from '@/lib/theme';

// OpenFreeMap needs no key and has no request limits. Any MapLibre style works here if it ever goes away.
const STYLE = process.env.EXPO_PUBLIC_MAP_STYLE || 'https://tiles.openfreemap.org/styles/positron';

export const KATHMANDU: [number, number] = [85.324, 27.7];

/** Tints the plain grey map so it belongs to the app. Layers that a style doesn't have are skipped. */
const tint: [layer: string, property: 'background-color' | 'fill-color' | 'line-color', color: string][] = [
  ['background', 'background-color', colors.page],
  ['landuse_residential', 'fill-color', '#E6EAF1'],
  ['park', 'fill-color', '#CFE3D3'],
  ['landcover_wood', 'fill-color', '#D6E6D8'],
  ['water', 'fill-color', '#BCD0E6'],
  ['waterway', 'line-color', '#BCD0E6'],
  ['building', 'fill-color', '#DDE2EB'],
];

/** Returns null when the browser can't draw maps, for example with WebGL turned off. */
export function createMap(container: HTMLElement, options: Partial<maplibregl.MapOptions>) {
  try {
    const map = new maplibregl.Map({
      container,
      style: STYLE,
      center: KATHMANDU,
      zoom: 11.5,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: false,
      ...options,
    });
    map.touchZoomRotate.disableRotation();
    map.on('style.load', () => {
      for (const [layer, property, color] of tint) {
        if (map.getLayer(layer)) map.setPaintProperty(layer, property, color);
      }
      // Place names step back, so the pins are what you see first.
      for (const layer of map.getStyle().layers) {
        if (layer.id.startsWith('label_')) map.setPaintProperty(layer.id, 'text-color', '#76809A');
      }
    });
    return map;
  } catch {
    return null;
  }
}
