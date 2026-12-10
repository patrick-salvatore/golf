import { A, useLocation } from '@solidjs/router';
import { Show } from 'solid-js';
import { ThemeToggle } from '~/components/ui';

const GearIcon = (props: { class?: string }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    class={props.class}
  >
    <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
  </svg>
);

const COURSE_CREATOR_PATHS = ['/courses'];

const Header = () => {
  const location = useLocation();
  const isCourseCreator = () =>
    COURSE_CREATOR_PATHS.some((p) => location.pathname.startsWith(p));

  const activeSection = () => {
    const p = location.pathname;
    if (p.startsWith('/bets')) return 'bets';
    if (p.startsWith('/stats') || p.startsWith('/track') || p.startsWith('/history') || p.startsWith('/bag')) {
      return 'stats';
    }
    return 'hub';
  };

  return (
    <Show when={!isCourseCreator()}>
      <header class="bg-ch-surface/92 backdrop-blur-md border-b-[1.5px] border-ch-border sticky top-0 z-50">
        <div class="max-w-lg mx-auto px-3 h-14 flex items-center justify-between gap-2">
          {/* Clubhouse Crest */}
          <A href="/" class="flex items-center gap-2 shrink-0 group">
            <div class="w-9 h-9 rounded-xl bg-ch-gold border-[1.5px] border-ch-gold-deep border-b-[3px] flex items-center justify-center text-ch-gold-ink shadow-sm group-active:translate-y-[1px] transition-transform">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.6"
                stroke-linecap="round"
                stroke-linejoin="round"
                class="w-4 h-4"
              >
                <path d="M5 21V4l12 4-12 4" />
                <circle cx="15" cy="18" r="3" />
              </svg>
            </div>
            <span class="hidden sm:inline font-display font-extrabold text-lg text-ch-ink tracking-tight">
              Clubhouse
            </span>
          </A>

          {/* Harness Sub-App Switcher Pill */}
          <nav class="flex items-center bg-ch-inset border-[1.5px] border-ch-border rounded-2xl p-1 text-xs font-display font-extrabold">
            <A
              href="/"
              class={`px-2.5 py-1.5 rounded-xl transition-all ${
                activeSection() === 'hub'
                  ? 'bg-ch-raised text-ch-ink border border-ch-border-strong shadow-sm'
                  : 'text-ch-muted hover:text-ch-ink'
              }`}
            >
              Hub
            </A>
            <A
              href="/bets"
              class={`px-2.5 py-1.5 rounded-xl transition-all flex items-center gap-1 ${
                activeSection() === 'bets'
                  ? 'bg-ch-gold text-ch-gold-ink shadow-sm'
                  : 'text-ch-muted hover:text-ch-gold'
              }`}
            >
              <span>🎲</span>
              <span>Games</span>
            </A>
            <A
              href="/stats"
              class={`px-2.5 py-1.5 rounded-xl transition-all flex items-center gap-1 ${
                activeSection() === 'stats'
                  ? 'bg-ch-turf text-ch-turf-ink shadow-sm'
                  : 'text-ch-muted hover:text-ch-turf'
              }`}
            >
              <span>📊</span>
              <span>Stats</span>
            </A>
          </nav>

          {/* Theme Toggle + Settings */}
          <div class="flex items-center gap-1.5 shrink-0">
            <ThemeToggle compact />
            <A
              href="/settings"
              class="ch-btn-3d w-9 h-9 flex items-center justify-center rounded-xl bg-ch-raised border-[1.5px] border-ch-border border-b-[3px] text-ch-muted hover:text-ch-ink hover:border-ch-border-strong transition-colors"
              title="Settings"
            >
              <GearIcon class="w-4 h-4" />
            </A>
          </div>
        </div>
      </header>
    </Show>
  );
};

export default Header;
