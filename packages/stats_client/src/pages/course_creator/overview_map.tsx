/**
 * CourseOverviewMap — 18-hole bird's-eye map showing all holes' fairways,
 * greens, bunkers, water, trajectories, and clickable hole badges.
 */

import { createEffect, createSignal, onCleanup, onMount } from 'solid-js';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { SATELLITE_STYLE } from './map_editor_utils';
import type { HoleDefinition } from '~/lib/db';

export interface CourseOverviewMapProps {
  courseLat: number;
  courseLng: number;
  holes: HoleDefinition[];
  selectedHoleNum: number;
  onSelectHole: (holeNum: number) => void;
}

export function CourseOverviewMap(props: CourseOverviewMapProps) {
  let container: HTMLDivElement | undefined;
  let map: maplibregl.Map | null = null;
  let markers: maplibregl.Marker[] = [];
  const [ready, setReady] = createSignal(false);

  onMount(() => {
    if (!container) return;
    map = new maplibregl.Map({
      container,
      style: SATELLITE_STYLE as any,
      center: [props.courseLng, props.courseLat],
      zoom: 15,
      pitchWithRotate: false,
    });

    map.addControl(new maplibregl.NavigationControl(), 'top-right');

    map.on('load', () => {
      if (!map) return;
      const empty: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [],
      };
      for (const id of [
        'ov-fairways',
        'ov-greens',
        'ov-bunkers',
        'ov-water',
        'ov-lateral',
        'ov-oob',
        'ov-trajectories',
      ]) {
        map.addSource(id, { type: 'geojson', data: empty });
      }

      map.addLayer({
        id: 'ov-fairways-fill',
        type: 'fill',
        source: 'ov-fairways',
        paint: { 'fill-color': '#84cc16', 'fill-opacity': 0.2 },
      });
      map.addLayer({
        id: 'ov-greens-fill',
        type: 'fill',
        source: 'ov-greens',
        paint: { 'fill-color': '#10b981', 'fill-opacity': 0.45 },
      });
      map.addLayer({
        id: 'ov-bunkers-fill',
        type: 'fill',
        source: 'ov-bunkers',
        paint: { 'fill-color': '#f59e0b', 'fill-opacity': 0.5 },
      });
      map.addLayer({
        id: 'ov-water-fill',
        type: 'fill',
        source: 'ov-water',
        paint: { 'fill-color': '#3b82f6', 'fill-opacity': 0.35 },
      });
      map.addLayer({
        id: 'ov-lateral-line',
        type: 'line',
        source: 'ov-lateral',
        paint: { 'line-color': '#ef4444', 'line-width': 2 },
      });
      map.addLayer({
        id: 'ov-oob-line',
        type: 'line',
        source: 'ov-oob',
        paint: {
          'line-color': '#ffffff',
          'line-width': 2,
          'line-dasharray': [4, 3],
        },
      });
      map.addLayer({
        id: 'ov-trajectories-line',
        type: 'line',
        source: 'ov-trajectories',
        paint: {
          'line-color': [
            'case',
            ['==', ['get', 'selected'], true],
            '#34d399',
            '#f59e0b',
          ],
          'line-width': [
            'case',
            ['==', ['get', 'selected'], true],
            4,
            2.5,
          ],
          'line-dasharray': [3, 2],
        },
      });

      setReady(true);
    });
  });

  createEffect(() => {
    if (!ready() || !map) return;

    markers.forEach((m) => m.remove());
    markers = [];

    const fairways: GeoJSON.Feature[] = [];
    const greens: GeoJSON.Feature[] = [];
    const bunkers: GeoJSON.Feature[] = [];
    const water: GeoJSON.Feature[] = [];
    const lateral: GeoJSON.Feature[] = [];
    const oob: GeoJSON.Feature[] = [];
    const trajectories: GeoJSON.Feature[] = [];
    const bounds = new maplibregl.LngLatBounds();
    let hasBounds = false;

    for (const h of props.holes) {
      const f = h.features;
      const isSelected = h.holeNumber === props.selectedHoleNum;

      for (const fw of f?.fairways ?? []) {
        fairways.push({ type: 'Feature', geometry: fw.geometry, properties: {} });
      }
      for (const g of f?.greens ?? []) {
        greens.push({ type: 'Feature', geometry: g.geometry, properties: {} });
      }
      for (const hz of f?.hazards ?? []) {
        const ht = hz.properties?.hazardType;
        if (ht === 'bunker') {
          bunkers.push({ type: 'Feature', geometry: hz.geometry, properties: {} });
        } else if (ht === 'water') {
          water.push({ type: 'Feature', geometry: hz.geometry, properties: {} });
        } else if (ht === 'lateral_water') {
          lateral.push({ type: 'Feature', geometry: hz.geometry, properties: {} });
        } else if (ht === 'out_of_bounds') {
          oob.push({ type: 'Feature', geometry: hz.geometry, properties: {} });
        }
      }

      const traj = f?.trajectories?.[0]?.geometry as GeoJSON.LineString | undefined;
      if (traj && traj.coordinates.length >= 2) {
        trajectories.push({
          type: 'Feature',
          geometry: traj,
          properties: { holeNumber: h.holeNumber, selected: isSelected },
        });
        for (const c of traj.coordinates) {
          bounds.extend(c as [number, number]);
          hasBounds = true;
        }
      }

      // Clickable hole number badge at green (or trajectory midpoint)
      let badgeCoord: [number, number] | null = null;
      if (h.lat && h.lng) {
        badgeCoord = [h.lng, h.lat];
      } else if (traj?.coordinates?.length) {
        badgeCoord = traj.coordinates[traj.coordinates.length - 1] as [number, number];
      }

      if (badgeCoord) {
        bounds.extend(badgeCoord);
        hasBounds = true;

        const el = document.createElement('button');
        el.style.cssText =
          `width:26px;height:26px;border-radius:50%;` +
          `background:${isSelected ? '#10b981' : '#0f172a'};` +
          `color:#ffffff;font-weight:800;font-size:11px;` +
          `border:2px solid ${isSelected ? '#ffffff' : '#34d399'};` +
          `display:flex;align-items:center;justify-content:center;` +
          `cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,0.6);`;
        el.textContent = String(h.holeNumber);
        el.title = `Hole ${h.holeNumber} (Par ${h.par}) — click to edit`;
        el.onclick = () => props.onSelectHole(h.holeNumber);

        markers.push(
          new maplibregl.Marker({ element: el, anchor: 'center' })
            .setLngLat(badgeCoord)
            .addTo(map!),
        );
      }
    }

    const setSrc = (id: string, features: GeoJSON.Feature[]) => {
      const src = map?.getSource(id) as maplibregl.GeoJSONSource | undefined;
      src?.setData({ type: 'FeatureCollection', features });
    };

    setSrc('ov-fairways', fairways);
    setSrc('ov-greens', greens);
    setSrc('ov-bunkers', bunkers);
    setSrc('ov-water', water);
    setSrc('ov-lateral', lateral);
    setSrc('ov-oob', oob);
    setSrc('ov-trajectories', trajectories);

    if (hasBounds) {
      map.fitBounds(bounds, { padding: 60, maxZoom: 16.5, duration: 500 });
    }
  });

  onCleanup(() => {
    markers.forEach((m) => m.remove());
    map?.remove();
    map = null;
  });

  return (
    <div class="relative w-full h-full">
      <div ref={container} class="w-full h-full" />
      <div class="absolute top-3 left-3 z-20 bg-slate-900/90 backdrop-blur border border-white/10 rounded-xl px-3.5 py-2 text-xs text-slate-300 shadow-lg">
        <span class="font-bold text-white">18-Hole Overview</span> · Click any hole badge to edit
      </div>
    </div>
  );
}
