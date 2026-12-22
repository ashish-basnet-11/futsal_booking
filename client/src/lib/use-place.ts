import * as Location from 'expo-location';
import { useState } from 'react';

import type { Place } from '@/lib/futsals';

/**
 * Where the player is, only once they ask for it. The place stays on the device: it's used to sort
 * the list and centre the map, and is never sent to our API.
 */
export function usePlace() {
  const [place, setPlace] = useState<Place | null>(null);
  const [finding, setFinding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function find() {
    setFinding(true);
    setProblem(null);
    try {
      const { granted } = await Location.requestForegroundPermissionsAsync();
      if (!granted) {
        setProblem('Location is off for this app. Allow it in your settings to see what’s near you.');
        return;
      }
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      // A new object each time, so asking again moves the map back even if the place is the same.
      setPlace({ latitude: coords.latitude, longitude: coords.longitude });
    } catch {
      setProblem('Your location couldn’t be found. Try again, or look around the map.');
    } finally {
      setFinding(false);
    }
  }

  return { place, finding, problem, find };
}
