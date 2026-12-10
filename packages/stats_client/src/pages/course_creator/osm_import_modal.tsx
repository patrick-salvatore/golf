import { Show, createSignal } from 'solid-js';
import {
  type ImportedHolePatch,
  type OsmCourseDataset,
  type OsmImportOptions,
  buildHolePatchesFromOsm,
  buildSingleHoleFeaturesFromArea,
  fetchOsmGolfCourse,
} from './osm_import';
import type { UnifiedHoleFeatures } from './types';

export interface OsmImportModalProps {
  courseLat: number;
  courseLng: number;
  courseName: string;
  selectedHoleNum: number;
  mapCenter: [number, number] | null;
  onClose: () => void;
  onApplyCoursePatches: (
    patches: Map<number, ImportedHolePatch>,
    mode: 'merge' | 'replace',
  ) => Promise<void>;
  onApplySingleHoleFeatures: (
    holeNum: number,
    features: UnifiedHoleFeatures,
    mode: 'merge' | 'replace',
  ) => Promise<void>;
}

export function OsmImportModal(props: OsmImportModalProps) {
  const [loading, setLoading] = createSignal(false);
  const [applying, setApplying] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [radiusMeters, setRadiusMeters] = createSignal(1200);
  const [dataset, setDataset] = createSignal<OsmCourseDataset | null>(null);

  const [scope, setScope] = createSignal<'course' | 'current_hole'>('course');
  const [areaRadiusYds, setAreaRadiusYds] = createSignal(220);

  const [options, setOptions] = createSignal<OsmImportOptions>({
    includeGreens: true,
    includeFairways: true,
    includeBunkers: true,
    includeWater: true,
    includeTrajectories: true,
    includeTees: true,
    autoComputePins: true,
    mode: 'merge',
  });

  const toggleOpt = (key: keyof OsmImportOptions) => {
    setOptions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleScan = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchOsmGolfCourse(
        props.courseLat,
        props.courseLng,
        radiusMeters(),
      );
      setDataset(data);
      if (data.holes.length === 0) {
        setScope('current_hole');
      }
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Failed to fetch OpenStreetMap data',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async () => {
    const data = dataset();
    if (!data) return;
    setApplying(true);
    try {
      if (scope() === 'course' && data.holes.length > 0) {
        const patches = buildHolePatchesFromOsm(data, options());
        await props.onApplyCoursePatches(patches, options().mode);
      } else {
        const center = props.mapCenter ?? [props.courseLng, props.courseLat];
        const features = buildSingleHoleFeaturesFromArea(
          data,
          center,
          areaRadiusYds(),
          options(),
        );
        await props.onApplySingleHoleFeatures(
          props.selectedHoleNum,
          features,
          options().mode,
        );
      }
      props.onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed');
    } finally {
      setApplying(false);
    }
  };

  const totalFeatureCount = () => {
    const d = dataset();
    if (!d) return 0;
    return (
      d.holes.length +
      d.greens.length +
      d.fairways.length +
      d.bunkers.length +
      d.waterHazards.length +
      d.lateralHazards.length
    );
  };

  return (
    <div class="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div class="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden">
        {/* Header */}
        <div class="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 class="text-lg font-black text-white flex items-center gap-2">
              <span>🗺️</span>
              <span>Auto-Import from OpenStreetMap</span>
            </h2>
            <p class="text-xs text-slate-400 mt-0.5">
              Pull mapped greens, bunkers, fairways, water, and hole lines for{' '}
              <span class="text-slate-200 font-semibold">{props.courseName}</span>
            </p>
          </div>
          <button
            onClick={props.onClose}
            class="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div class="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Scan bar */}
          <div class="flex items-center gap-2">
            <div class="flex-1">
              <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Search Radius
              </label>
              <select
                value={radiusMeters()}
                onChange={(e) => setRadiusMeters(parseInt(e.currentTarget.value, 10))}
                class="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
              >
                <option value={800}>800 m (9-hole / compact)</option>
                <option value={1200}>1,200 m (standard 18-hole)</option>
                <option value={1800}>1,800 m (large resort / 27-hole)</option>
              </select>
            </div>
            <button
              onClick={handleScan}
              disabled={loading()}
              class="mt-5 px-4 py-2 rounded-lg font-bold text-sm bg-emerald-500 hover:bg-emerald-400 text-white disabled:opacity-50 transition-colors"
            >
              {loading() ? 'Scanning…' : dataset() ? 'Rescan' : 'Scan Course'}
            </button>
          </div>

          <Show when={error()}>
            <div class="bg-red-500/10 border border-red-500/30 rounded-xl p-3 text-xs text-red-300">
              {error()}
            </div>
          </Show>

          <Show when={dataset()}>
            {(d) => (
              <div class="space-y-4">
                {/* Summary counts */}
                <div class="bg-slate-800/70 border border-white/10 rounded-xl p-3.5">
                  <div class="flex items-center justify-between mb-2">
                    <span class="text-xs font-bold text-slate-300">
                      {d().courseName ? `Detected: ${d().courseName}` : 'OSM Features Found'}
                    </span>
                    <span class="text-[11px] font-mono text-emerald-400">
                      {totalFeatureCount()} elements
                    </span>
                  </div>
                  <div class="grid grid-cols-3 gap-2 text-center">
                    <div class="bg-slate-900/70 rounded-lg p-2">
                      <div class="text-lg font-black text-white">{d().holes.length}</div>
                      <div class="text-[10px] text-slate-400">Holes</div>
                    </div>
                    <div class="bg-slate-900/70 rounded-lg p-2">
                      <div class="text-lg font-black text-emerald-400">{d().greens.length}</div>
                      <div class="text-[10px] text-slate-400">Greens</div>
                    </div>
                    <div class="bg-slate-900/70 rounded-lg p-2">
                      <div class="text-lg font-black text-lime-400">{d().fairways.length}</div>
                      <div class="text-[10px] text-slate-400">Fairways</div>
                    </div>
                    <div class="bg-slate-900/70 rounded-lg p-2">
                      <div class="text-lg font-black text-amber-400">{d().bunkers.length}</div>
                      <div class="text-[10px] text-slate-400">Bunkers</div>
                    </div>
                    <div class="bg-slate-900/70 rounded-lg p-2">
                      <div class="text-lg font-black text-blue-400">
                        {d().waterHazards.length + d().lateralHazards.length}
                      </div>
                      <div class="text-[10px] text-slate-400">Water / Penalty</div>
                    </div>
                    <div class="bg-slate-900/70 rounded-lg p-2">
                      <div class="text-lg font-black text-slate-300">{d().tees.length}</div>
                      <div class="text-[10px] text-slate-400">Tees</div>
                    </div>
                  </div>
                </div>

                {/* Scope selector */}
                <div class="space-y-2">
                  <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Import Scope
                  </label>
                  <div class="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setScope('course')}
                      disabled={d().holes.length === 0}
                      class={`p-2.5 rounded-xl border text-left transition-all disabled:opacity-40 ${
                        scope() === 'course'
                          ? 'bg-emerald-500/15 border-emerald-500 text-white'
                          : 'bg-slate-800 border-white/10 text-slate-400'
                      }`}
                    >
                      <div class="text-xs font-bold">All {d().holes.length} Holes</div>
                      <div class="text-[10px] text-slate-400">
                        Auto-assigns each feature to its hole
                      </div>
                    </button>
                    <button
                      onClick={() => setScope('current_hole')}
                      class={`p-2.5 rounded-xl border text-left transition-all ${
                        scope() === 'current_hole'
                          ? 'bg-emerald-500/15 border-emerald-500 text-white'
                          : 'bg-slate-800 border-white/10 text-slate-400'
                      }`}
                    >
                      <div class="text-xs font-bold">Hole {props.selectedHoleNum} Only</div>
                      <div class="text-[10px] text-slate-400">
                        Pulls features near current map view
                      </div>
                    </button>
                  </div>

                  <Show when={scope() === 'current_hole'}>
                    <div class="flex items-center gap-3 pt-1">
                      <span class="text-[11px] text-slate-400">Area radius:</span>
                      <input
                        type="range"
                        min={80}
                        max={400}
                        step={20}
                        value={areaRadiusYds()}
                        onInput={(e) => setAreaRadiusYds(parseInt(e.currentTarget.value, 10))}
                        class="flex-1 accent-emerald-400"
                      />
                      <span class="text-xs font-mono text-emerald-400">{areaRadiusYds()} yds</span>
                    </div>
                  </Show>
                </div>

                {/* Feature checkboxes */}
                <div class="space-y-2">
                  <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Features to Include
                  </label>
                  <div class="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['includeGreens', '⛳ Greens'],
                        ['includeFairways', '🌿 Fairways'],
                        ['includeBunkers', '🏖 Bunkers'],
                        ['includeWater', '💧 Water & Penalty'],
                        ['includeTrajectories', '〰️ Trajectories'],
                        ['includeTees', '🎯 Tee Boxes'],
                        ['autoComputePins', '📍 Auto F/C/B Pins'],
                      ] as const
                    ).map(([key, label]) => (
                      <label class="flex items-center gap-2 bg-slate-800/60 border border-white/5 rounded-lg px-3 py-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(options()[key])}
                          onChange={() => toggleOpt(key)}
                          class="accent-emerald-500"
                        />
                        <span class="text-xs font-semibold text-slate-200">{label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Merge vs Replace */}
                <div class="flex items-center gap-2">
                  <button
                    onClick={() => setOptions((p) => ({ ...p, mode: 'merge' }))}
                    class={`flex-1 py-2 rounded-lg text-xs font-bold border ${
                      options().mode === 'merge'
                        ? 'bg-blue-500/20 border-blue-500 text-blue-300'
                        : 'bg-slate-800 border-white/10 text-slate-400'
                    }`}
                  >
                    Merge with Existing
                  </button>
                  <button
                    onClick={() => setOptions((p) => ({ ...p, mode: 'replace' }))}
                    class={`flex-1 py-2 rounded-lg text-xs font-bold border ${
                      options().mode === 'replace'
                        ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                        : 'bg-slate-800 border-white/10 text-slate-400'
                    }`}
                  >
                    Replace Existing Features
                  </button>
                </div>
              </div>
            )}
          </Show>
        </div>

        {/* Footer */}
        <div class="px-5 py-3.5 border-t border-slate-800 flex items-center justify-between bg-slate-950/40">
          <span class="text-[10px] text-slate-500">
            Data © OpenStreetMap contributors (ODbL)
          </span>
          <div class="flex items-center gap-2">
            <button
              onClick={props.onClose}
              class="px-3 py-2 rounded-lg text-xs font-bold bg-slate-800 text-slate-300 hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              onClick={handleImport}
              disabled={!dataset() || totalFeatureCount() === 0 || applying()}
              class="px-4 py-2 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-white disabled:opacity-40"
            >
              {applying() ? 'Importing…' : 'Import Features'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
