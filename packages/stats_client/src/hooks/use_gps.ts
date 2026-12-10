/**
 * useGps — reactive SolidJS hook for the browser Geolocation API.
 *
 * Wraps watchPosition with:
 *   - Permissions API pre-check so denied state is detected immediately,
 *     before the native prompt fires (and on repeat visits with no prompt)
 *   - High-accuracy mode
 *   - 3-metre jitter filter (avoids thrashing on tiny movements)
 *   - Last-known-position persisted to localStorage so the map opens in the
 *     right place before the GPS lock is acquired
 *   - Full SolidJS lifecycle (onCleanup clears the watch)
 */

import { createSignal, onCleanup } from 'solid-js';
import * as turf from '@turf/turf';

export interface GpsCoords {
  lat: number;
  lng: number;
  accuracy: number;        // metres
  heading: number | null;  // degrees, null if unavailable
  speed: number | null;    // m/s, null if unavailable
}

export type GpsStatus =
  | 'idle'         // not started
  | 'acquiring'    // watchPosition called, waiting for first fix
  | 'active'       // receiving fixes
  | 'denied'       // permission denied by user or OS
  | 'unavailable'; // position unavailable / timeout

const STORAGE_KEY = 'caddy_last_gps';
const JITTER_THRESHOLD_M = 3; // ignore updates < 3 m

export function useGps() {
  const [coords, setCoords] = createSignal<GpsCoords | null>(null);
  const [status, setStatus] = createSignal<GpsStatus>('idle');
  const [error, setError] = createSignal<string | null>(null);

  let watchId: number | null = null;
  let lastCoords: GpsCoords | null = null;
  let permissionWatcher: PermissionStatus | null = null;

  const stop = () => {
    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
    }
  };

  const start = async () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('unavailable');
      setError('Geolocation is not supported by this browser.');
      return;
    }

    // Use the Permissions API (where available) to detect denied state before
    // calling watchPosition — avoids a silent failure on repeat visits.
    if ('permissions' in navigator) {
      try {
        const result = await navigator.permissions.query({ name: 'geolocation' });

        if (result.state === 'denied') {
          setStatus('denied');
          setError('Location permission denied. Enable it in your device settings.');
          return;
        }

        // Keep a reference so we can clean up the listener later.
        permissionWatcher = result;

        // React to future permission changes while the caddy screen is open.
        result.onchange = () => {
          if (result.state === 'denied') {
            stop();
            setStatus('denied');
            setError('Location permission denied. Enable it in your device settings.');
          } else if (result.state === 'granted' && status() !== 'active') {
            // Permission was re-granted (e.g. user went to settings and came back).
            start();
          }
        };
      } catch {
        // Permissions API not fully supported — fall through to watchPosition.
      }
    }

    stop();
    setStatus('acquiring');
    setError(null);

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const next: GpsCoords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          heading: pos.coords.heading,
          speed: pos.coords.speed,
        };

        // Suppress tiny jitter — only update when moved ≥ threshold
        if (lastCoords) {
          const moved = turf.distance(
            turf.point([lastCoords.lng, lastCoords.lat]),
            turf.point([next.lng, next.lat]),
            { units: 'meters' },
          );
          if (moved < JITTER_THRESHOLD_M) return;
        }

        lastCoords = next;
        setCoords(next);
        setStatus('active');
        setError(null);

        // Persist so map can warm-start on next open
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify({ lat: next.lat, lng: next.lng }));
        } catch {
          // ignore storage errors
        }
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setStatus('denied');
          setError('Location permission denied. Enable it in your device settings.');
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setStatus('unavailable');
          setError('Position unavailable. Check that location services are on.');
        } else {
          setStatus('unavailable');
          setError('Location request timed out. Move to an open area and try again.');
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 15_000,
      },
    );
  };

  /** Returns the last persisted position from localStorage (before GPS locks). */
  const lastKnownPosition = (): { lat: number; lng: number } | null => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return null;
  };

  onCleanup(() => {
    stop();
    if (permissionWatcher) {
      permissionWatcher.onchange = null;
      permissionWatcher = null;
    }
  });

  return { coords, status, error, start, stop, lastKnownPosition };
}
