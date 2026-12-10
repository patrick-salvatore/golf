import { trackingMode, setTrackingMode } from '~/lib/tracking_mode';
import { Show } from 'solid-js';
import { Badge, Card, PageHeader, PageShell } from '~/components/ui';

const FEATURES = [
  { label: 'Fairway / GIR / Putts', legacy: true, advanced: true },
  { label: 'SG: Putting', legacy: true, advanced: true },
  { label: 'SG: Off-the-Tee', legacy: false, advanced: true },
  { label: 'SG: Approach', legacy: false, advanced: true },
  { label: 'SG: Around the Green', legacy: false, advanced: true },
  { label: 'Club usage stats', legacy: false, advanced: true },
] as const;

export default function SettingsTracking() {
  return (
    <PageShell size="sm">
      <PageHeader
        backHref="/settings"
        eyebrow="Golf Stats"
        eyebrowTone="turf"
        title="Stat Tracking"
        subtitle="Choose your on-course entry style"
      />

      <div class="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => setTrackingMode('legacy')} class="text-left">
          <Card
            tone={trackingMode() === 'legacy' ? 'turf' : 'default'}
            interactive
            class="h-full space-y-2.5"
          >
            <div class="flex items-center justify-between">
              <div
                class={`w-10 h-10 rounded-xl flex items-center justify-center text-lg ${
                  trackingMode() === 'legacy'
                    ? 'bg-ch-turf text-ch-turf-ink'
                    : 'bg-ch-raised text-ch-muted'
                }`}
              >
                📋
              </div>
              <Show when={trackingMode() === 'legacy'}>
                <Badge tone="turf" size="xs">Active</Badge>
              </Show>
            </div>
            <div>
              <div class="font-display font-extrabold text-sm text-ch-ink">Legacy</div>
              <p class="text-[11px] text-ch-muted mt-0.5 leading-snug">
                Fast per-hole entry: Fairway, GIR, chips &amp; putts.
              </p>
            </div>
          </Card>
        </button>

        <button type="button" onClick={() => setTrackingMode('advanced')} class="text-left">
          <Card
            tone={trackingMode() === 'advanced' ? 'violet' : 'default'}
            interactive
            class="h-full space-y-2.5"
          >
            <div class="flex items-center justify-between">
              <div
                class={`w-10 h-10 rounded-xl flex items-center justify-center text-lg ${
                  trackingMode() === 'advanced'
                    ? 'bg-ch-violet text-ch-violet-ink'
                    : 'bg-ch-raised text-ch-muted'
                }`}
              >
                ⚡
              </div>
              <Show when={trackingMode() === 'advanced'}>
                <Badge tone="violet" size="xs">Active</Badge>
              </Show>
            </div>
            <div>
              <div class="font-display font-extrabold text-sm text-ch-ink">Advanced</div>
              <p class="text-[11px] text-ch-muted mt-0.5 leading-snug">
                Shot-by-shot with club, distance &amp; lie. Full SG.
              </p>
            </div>
          </Card>
        </button>
      </div>

      <Card padding="none" class="overflow-hidden">
        <div class="grid grid-cols-[1fr_64px_64px] px-4 py-2.5 bg-ch-inset border-b border-ch-border">
          <span class="text-[10px] font-black uppercase tracking-wider text-ch-muted">Feature</span>
          <span class="text-[10px] font-black uppercase tracking-wider text-ch-muted text-center">Legacy</span>
          <span class="text-[10px] font-black uppercase tracking-wider text-ch-muted text-center">Adv.</span>
        </div>
        {FEATURES.map(({ label, legacy, advanced }, i) => (
          <div
            class={`grid grid-cols-[1fr_64px_64px] px-4 py-3 ${
              i < FEATURES.length - 1 ? 'border-b border-ch-border/60' : ''
            }`}
          >
            <span class="text-xs font-semibold text-ch-ink">{label}</span>
            <span class={`text-center text-sm font-black ${legacy ? 'text-ch-turf' : 'text-ch-subtle'}`}>
              {legacy ? '✓' : '—'}
            </span>
            <span class={`text-center text-sm font-black ${advanced ? 'text-ch-violet' : 'text-ch-subtle'}`}>
              {advanced ? '✓' : '—'}
            </span>
          </div>
        ))}
      </Card>

      <p class="text-[11px] text-ch-muted text-center leading-relaxed px-2">
        Mode locks when a round starts. Rounds that already have shot data reopen in Advanced mode.
      </p>
    </PageShell>
  );
}
