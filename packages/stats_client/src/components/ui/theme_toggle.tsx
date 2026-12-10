import { isLightTheme, toggleTheme } from '~/lib/theme';

export function ThemeToggle(props: { compact?: boolean; class?: string }) {
  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={isLightTheme() ? 'Switch to Augusta Arcade Dark' : 'Switch to Sunlit Scorecard Light'}
      class={`ch-btn-3d inline-flex items-center justify-center gap-1.5 rounded-xl bg-ch-raised border-[1.5px] border-ch-border border-b-[3px] hover:border-ch-gold/60 text-ch-ink font-display font-bold text-xs transition-colors cursor-pointer ${
        props.compact ? 'w-9 h-9 p-0' : 'px-3 py-2'
      } ${props.class ?? ''}`}
      aria-label="Toggle color theme"
    >
      <span class="text-sm leading-none">{isLightTheme() ? '🌙' : '☀️'}</span>
      {!props.compact && (
        <span>{isLightTheme() ? 'Augusta Dark' : 'Sunlit Mode'}</span>
      )}
    </button>
  );
}
