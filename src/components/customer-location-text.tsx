import React, { useEffect, useState } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';

import { distanceKm, etaMinutesFromDistance } from '../lib/geo';
import { getAddressFromCoords } from '../lib/location';

const addressCache = new Map<string, string>();

function coordKey(lat: number, lng: number): string {
  return `${lat.toFixed(4)},${lng.toFixed(4)}`;
}

export interface CustomerLocationTextProps {
  latitude: number | null | undefined;
  longitude: number | null | undefined;
  address?: string | null;
  mechanicLat?: number | null;
  mechanicLng?: number | null;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}

/**
 * Displays the customer's readable location (address + GPS coordinates + optional distance/ETA)
 * using an in-memory geocode cache to avoid redundant lookups.
 */
export default function CustomerLocationText({
  latitude,
  longitude,
  address,
  mechanicLat,
  mechanicLng,
  style,
  numberOfLines = 2,
}: CustomerLocationTextProps) {
  const hasCoords = latitude != null && longitude != null;
  const key = hasCoords ? coordKey(latitude, longitude) : null;
  const cached = key ? addressCache.get(key) ?? null : null;
  const [resolvedAddress, setResolvedAddress] = useState<string | null>(
    address?.trim() || cached
  );

  useEffect(() => {
    if (address?.trim()) {
      return;
    }
    if (!hasCoords || !key) {
      return;
    }
    const existing = addressCache.get(key);
    if (existing) {
      return;
    }

    let cancelled = false;
    getAddressFromCoords(latitude, longitude)
      .then((place) => {
        if (!cancelled && place) {
          addressCache.set(key, place);
          setResolvedAddress(place);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [address, hasCoords, key, latitude, longitude]);

  const effectiveAddress = address?.trim() || cached || resolvedAddress;

  let distanceSuffix = '';
  if (hasCoords && mechanicLat != null && mechanicLng != null) {
    const km = distanceKm(mechanicLat, mechanicLng, latitude, longitude);
    distanceSuffix = ` · ${km.toFixed(1)} km (~${etaMinutesFromDistance(km)} min)`;
  }

  let label = 'Location not shared';
  if (hasCoords) {
    const coordsStr = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
    label = effectiveAddress
      ? `${effectiveAddress} (${coordsStr})${distanceSuffix}`
      : `GPS: ${coordsStr}${distanceSuffix}`;
  } else if (effectiveAddress) {
    label = effectiveAddress;
  }

  return (
    <Text selectable style={style} numberOfLines={numberOfLines}>
      {label}
    </Text>
  );
}
