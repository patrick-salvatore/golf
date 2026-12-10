import { A } from '@solidjs/router';
import { createSignal, Show } from 'solid-js';
import { useAuth } from '~/context/auth_provider';
import * as userApi from '~/api/users';
import {
  Badge,
  Button,
  Card,
  Input,
  PageHeader,
  PageShell,
  SectionHeader,
  ThemeToggle,
} from '~/components/ui';

export default function Settings() {
  const { user, setUser, logout } = useAuth();
  const [displayName, setDisplayName] = createSignal(
    user()?.display_name || user()?.displayName || user()?.username || '',
  );
  const [handicap, setHandicap] = createSignal(
    user()?.handicap_index !== undefined && user()?.handicap_index !== null
      ? String(user()?.handicap_index)
      : user()?.handicapIndex !== undefined && user()?.handicapIndex !== null
        ? String(user()?.handicapIndex)
        : '',
  );
  const [saving, setSaving] = createSignal(false);
  const [savedMsg, setSavedMsg] = createSignal('');

  const handleSaveProfile = async (e: Event) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    try {
      const hcpVal = handicap().trim() === '' ? null : Number(handicap());
      const updated = await userApi.updateMe({
        display_name: displayName().trim() || null,
        handicap_index: hcpVal !== null && !Number.isNaN(hcpVal) ? hcpVal : null,
      });
      await setUser({
        ...user()!,
        displayName: updated.display_name,
        display_name: updated.display_name,
        handicapIndex: updated.handicap_index,
        handicap_index: updated.handicap_index,
      });
      setSavedMsg('Saved!');
      setTimeout(() => setSavedMsg(''), 2500);
    } catch {
      setSavedMsg('Could not sync right now.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageShell size="sm">
      <PageHeader
        backHref="/"
        eyebrow="Clubhouse"
        title="Settings"
        subtitle={`@${user()?.username}`}
      />

      {/* Appearance / Sunlight Mode */}
      <Card tone="gold" padding="md" class="flex items-center justify-between gap-3">
        <div>
          <div class="text-xs font-black uppercase tracking-wider text-ch-gold">
            Course Display Theme
          </div>
          <div class="text-xs text-ch-muted mt-0.5">
            Switch between Augusta Dark &amp; Sunlit Scorecard
          </div>
        </div>
        <ThemeToggle />
      </Card>

      {/* Player Profile & Handicap */}
      <Card padding="md">
        <form onSubmit={handleSaveProfile} class="space-y-4">
          <div class="flex items-center justify-between">
            <span class="text-xs font-black uppercase tracking-wider text-ch-turf">
              Golfer Profile &amp; Handicap
            </span>
            <Show when={savedMsg()}>
              <Badge tone="turf" size="xs">{savedMsg()}</Badge>
            </Show>
          </div>

          <Input
            label="Display Name (shown on scorecards & bets)"
            type="text"
            value={displayName()}
            onInput={(e) => setDisplayName(e.currentTarget.value)}
            placeholder={user()?.username}
          />

          <Input
            label="Default Handicap Index (for Net Money Games)"
            type="number"
            step="0.1"
            min="-10"
            max="54"
            value={handicap()}
            onInput={(e) => setHandicap(e.currentTarget.value)}
            placeholder="e.g. 12.4"
          />

          <Button type="submit" variant="turf" fullWidth loading={saving()}>
            Save Golfer Profile
          </Button>
        </form>
      </Card>

      {/* Equipment & Stats Links */}
      <div class="space-y-2.5">
        <SectionHeader title="Stats & Equipment" />

        <A href="/stats/bag" class="block">
          <Card interactive padding="md" class="flex items-center gap-3.5">
            <div class="w-11 h-11 rounded-xl bg-ch-turf/15 border border-ch-turf/30 text-ch-turf flex items-center justify-center text-xl shrink-0">
              🏌️
            </div>
            <div class="flex-1 min-w-0">
              <div class="font-display font-extrabold text-sm text-ch-ink">My Golf Bag</div>
              <div class="text-xs text-ch-muted">Manage the clubs you carry</div>
            </div>
            <span class="text-ch-muted font-bold">→</span>
          </Card>
        </A>

        <A href="/settings/tracking" class="block">
          <Card interactive padding="md" class="flex items-center gap-3.5">
            <div class="w-11 h-11 rounded-xl bg-ch-violet/15 border border-ch-violet/30 text-ch-violet flex items-center justify-center text-xl shrink-0">
              📈
            </div>
            <div class="flex-1 min-w-0">
              <div class="font-display font-extrabold text-sm text-ch-ink">Stat Tracking Mode</div>
              <div class="text-xs text-ch-muted">Legacy quick-entry or Advanced shot-by-shot</div>
            </div>
            <span class="text-ch-muted font-bold">→</span>
          </Card>
        </A>
      </div>

      <Button variant="coral" fullWidth onClick={() => logout()}>
        Switch Account / Sign Out
      </Button>
    </PageShell>
  );
}
