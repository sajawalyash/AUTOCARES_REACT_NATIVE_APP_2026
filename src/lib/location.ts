import * as Location from 'expo-location';

export type Coords = { latitude: number; longitude: number };

export async function getCurrentCoords(options?: {
  fresh?: boolean;
}): Promise<{ coords: Coords; error: null } | { coords: null; error: string }> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      return { coords: null, error: 'Location permission was denied.' };
    }

    const preferFresh = options?.fresh ?? true;
    let position: Location.LocationObject | null = null;

    if (preferFresh) {
      position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      }).catch(() => null);
      if (!position) {
        position = await Location.getLastKnownPositionAsync({}).catch(() => null);
      }
    } else {
      position = await Location.getLastKnownPositionAsync({}).catch(() => null);
      if (!position) {
        position = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
      }
    }

    if (!position) {
      return { coords: null, error: 'Could not determine device location.' };
    }

    return {
      coords: {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      },
      error: null,
    };
  } catch (err) {
    return {
      coords: null,
      error: err instanceof Error ? err.message : 'Could not get device location.',
    };
  }
}

export async function watchCurrentCoords(
  onCoords: (coords: Coords) => void
): Promise<Location.LocationSubscription | null> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      return null;
    }

    return await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.Balanced,
        distanceInterval: 15,
        timeInterval: 10000,
      },
      (position) => {
        onCoords({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      }
    );
  } catch {
    return null;
  }
}

export async function getAddressFromCoords(
  latitude: number,
  longitude: number
): Promise<string | null> {
  try {
    const results = await Location.reverseGeocodeAsync({ latitude, longitude });
    if (results && results.length > 0) {
      const first = results[0];
      const parts = [
        first.name || first.street,
        first.district || first.subregion || first.city,
      ].filter(Boolean);
      return parts.join(', ') || first.city || first.region || null;
    }
  } catch {
    // Reverse geocode fallback
  }
  return null;
}
