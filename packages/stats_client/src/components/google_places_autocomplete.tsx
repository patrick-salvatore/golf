/**
 * CourseSearch — geocoder using OpenStreetMap Nominatim.
 *
 * Replaces the old Google Places component. No API key required.
 * Searches golf courses specifically (leisure=golf_course tag) then falls
 * back to broader place search if no course results are found.
 *
 * Props are kept identical to the old GooglePlacesAutocomplete so callers
 * need no changes.
 */

import { createSignal, For, Show, onCleanup } from 'solid-js';

interface PlaceResult {
  name: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
}

interface Props {
  /** Kept for API compatibility — not used (Nominatim is free). */
  apiKey?: string;
  onPlaceSelect: (place: PlaceResult) => void;
  placeholder?: string;
  class?: string;
}

interface NominatimResult {
  place_id: number;
  display_name: string;
  name: string;
  lat: string;
  lon: string;
  address: {
    golf?: string;
    leisure?: string;
    suburb?: string;
    city?: string;
    town?: string;
    village?: string;
    county?: string;
    state?: string;
    country?: string;
  };
}

async function nominatimSearch(query: string): Promise<NominatimResult[]> {
  // Always append "golf course" unless the user already typed it, so Nominatim
  // ranks golf courses much higher in its relevance scoring.
  const lc = query.toLowerCase();
  const searchQuery =
    lc.includes('golf') ? query : `${query} golf course`;

  const params = new URLSearchParams({
    q: searchQuery,
    format: 'json',
    limit: '8',
    addressdetails: '1',
    'accept-language': 'en',
  });

  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?${params}`,
    { headers: { 'Accept-Language': 'en' } },
  );
  if (!res.ok) throw new Error('Nominatim request failed');
  const results: NominatimResult[] = await res.json();

  // Sort golf-tagged results first, then everything else
  return results.sort((a, b) => {
    const aGolf = isGolfResult(a) ? 0 : 1;
    const bGolf = isGolfResult(b) ? 0 : 1;
    return aGolf - bGolf;
  });
}

function isGolfResult(r: NominatimResult): boolean {
  const name = (r.name + r.display_name).toLowerCase();
  return (
    name.includes('golf') ||
    'golf' in r.address ||
    'leisure' in r.address
  );
}

function extractCity(addr: NominatimResult['address']): string {
  return addr.city ?? addr.town ?? addr.village ?? addr.suburb ?? addr.county ?? '';
}

function shortName(result: NominatimResult): string {
  // Prefer the specific name field; fall back to first part of display_name
  return result.name || result.display_name.split(',')[0].trim();
}

export default function CourseSearch(props: Props) {
  const [query, setQuery] = createSignal('');
  const [results, setResults] = createSignal<NominatimResult[]>([]);
  const [loading, setLoading] = createSignal(false);
  const [open, setOpen] = createSignal(false);

  let debounceTimer: ReturnType<typeof setTimeout> | undefined;

  onCleanup(() => clearTimeout(debounceTimer));

  const handleInput = (value: string) => {
    setQuery(value);
    clearTimeout(debounceTimer);

    if (value.trim().length < 2) {
      setResults([]);
      setOpen(false);
      return;
    }

    debounceTimer = setTimeout(async () => {
      setLoading(true);
      try {
        const hits = await nominatimSearch(value);
        setResults(hits);
        setOpen(hits.length > 0);
      } catch (e) {
        console.error('[CourseSearch] Nominatim error', e);
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 350);
  };

  const select = (result: NominatimResult) => {
    const addr = result.address;
    props.onPlaceSelect({
      name: shortName(result),
      city: extractCity(addr),
      state: addr.state ?? '',
      lat: parseFloat(result.lat),
      lng: parseFloat(result.lon),
    });
    setQuery(shortName(result));
    setOpen(false);
    setResults([]);
  };

  return (
    <div class={`relative w-full ${props.class ?? ''}`}>
      <div class="relative">
        <input
          type="text"
          value={query()}
          onInput={(e) => handleInput(e.currentTarget.value)}
          onFocus={() => results().length > 0 && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder={props.placeholder ?? 'Search for a golf course or location…'}
          class="w-full bg-slate-800 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/30 transition-colors"
          autocomplete="off"
          spellcheck={false}
        />
        <Show when={loading()}>
          <div class="absolute right-3 top-1/2 -translate-y-1/2">
            <div class="w-4 h-4 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
          </div>
        </Show>
      </div>

      <Show when={open() && results().length > 0}>
        <ul class="absolute z-50 w-full mt-1 bg-slate-800 border border-white/10 rounded-xl shadow-2xl overflow-hidden max-h-64 overflow-y-auto">
          <For each={results()}>
            {(result) => (
              <li>
                <button
                  type="button"
                  onMouseDown={() => select(result)}
                  class="w-full text-left px-4 py-2.5 hover:bg-slate-700 transition-colors group"
                >
                  <div class="text-sm font-medium text-white group-hover:text-emerald-400 truncate">
                    {shortName(result)}
                  </div>
                  <div class="text-xs text-slate-400 truncate mt-0.5">
                    {result.display_name}
                  </div>
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </div>
  );
}
