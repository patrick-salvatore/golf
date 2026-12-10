import type { JSX } from 'solid-js';
import type { GameType } from '~/bets/engine/types';

/**
 * Playful outlined golf game illustrations inspired by arcade/clubhouse iconography.
 */

export function GoldCoinIcon(props: { class?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" class={props.class ?? 'w-7 h-7'}>
      <circle cx="18" cy="18" r="15" fill="#F5C443" stroke="#7A5207" stroke-width="2" />
      <circle cx="18" cy="18" r="11" fill="#FDE073" stroke="#B88612" stroke-width="1.5" />
      <path
        d="M18 10.5V25.5M21.2 13.8C21.2 12.4 19.8 11.5 18 11.5C16.1 11.5 14.8 12.5 14.8 13.8C14.8 15.2 16 15.9 18 16.4C20 16.9 21.4 17.6 21.4 19.3C21.4 20.9 19.9 22 18 22C16 22 14.6 20.9 14.6 19.3"
        stroke="#8A5E08"
        stroke-width="2.2"
        stroke-linecap="round"
      />
    </svg>
  );
}

export function TrophyIcon(props: { class?: string }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" class={props.class ?? 'w-9 h-9'}>
      <path d="M10 10H6C6 15 8.5 18.5 12.5 19" stroke="#7A5207" stroke-width="2.2" stroke-linecap="round" />
      <path d="M30 10H34C34 15 31.5 18.5 27.5 19" stroke="#7A5207" stroke-width="2.2" stroke-linecap="round" />
      <path
        d="M11 7H29V15C29 20.5 25 24.5 20 24.5C15 24.5 11 20.5 11 15V7Z"
        fill="#F5C443"
        stroke="#7A5207"
        stroke-width="2"
        stroke-linejoin="round"
      />
      <path d="M20 11L21.4 13.8L24.5 14.2L22.2 16.4L22.8 19.5L20 18L17.2 19.5L17.8 16.4L15.5 14.2L18.6 13.8L20 11Z" fill="#FFF4C2" stroke="#9A6B0A" stroke-width="1.2" stroke-linejoin="round" />
      <rect x="17.5" y="24.5" width="5" height="5.5" fill="#D9A11E" stroke="#7A5207" stroke-width="1.8" />
      <rect x="12" y="30" width="16" height="4.5" rx="1.5" fill="#7A4B1E" stroke="#4A2C10" stroke-width="1.8" />
    </svg>
  );
}

export function CaddieMascotIcon(props: { class?: string }) {
  return (
    <svg viewBox="0 0 44 44" fill="none" class={props.class ?? 'w-11 h-11'}>
      <circle cx="22" cy="22" r="20" fill="#FFFDF7" stroke="#D5DFD8" stroke-width="1.8" />
      {/* Ears */}
      <ellipse cx="11.5" cy="24" rx="4.5" ry="7.5" fill="#E8C27A" stroke="#3B2A14" stroke-width="1.6" />
      <ellipse cx="32.5" cy="24" rx="4.5" ry="7.5" fill="#E8C27A" stroke="#3B2A14" stroke-width="1.6" />
      {/* Face */}
      <circle cx="22" cy="23.5" r="10.5" fill="#F7DCA4" stroke="#3B2A14" stroke-width="1.6" />
      {/* Visor */}
      <path d="M12.5 17C14 12.5 30 12.5 31.5 17H12.5Z" fill="#24A159" stroke="#16462C" stroke-width="1.6" stroke-linejoin="round" />
      <path d="M11 17.5H33" stroke="#16462C" stroke-width="2.2" stroke-linecap="round" />
      {/* Eyes & nose */}
      <circle cx="18.2" cy="22.5" r="1.5" fill="#1F2937" />
      <circle cx="25.8" cy="22.5" r="1.5" fill="#1F2937" />
      <ellipse cx="22" cy="26" rx="2.4" ry="1.7" fill="#3B2A14" />
      <path d="M19.5 29C20.5 30.2 23.5 30.2 24.5 29" stroke="#3B2A14" stroke-width="1.5" stroke-linecap="round" />
    </svg>
  );
}

export function GameTypeIllustration(props: { type: GameType; class?: string }): JSX.Element {
  const cls = props.class ?? 'w-11 h-11';

  switch (props.type) {
    case 'match_play':
      return (
        <svg viewBox="0 0 48 48" fill="none" class={cls}>
          <ellipse cx="24" cy="35" rx="15" ry="6.5" fill="#2E9E5B" stroke="#143D24" stroke-width="2" />
          <ellipse cx="24" cy="33.5" rx="14" ry="5.5" fill="#47C476" stroke="#143D24" stroke-width="1.8" />
          <line x1="18" y1="33" x2="18" y2="12" stroke="#143D24" stroke-width="2.2" stroke-linecap="round" />
          <path d="M18 12L8 16.5L18 21V12Z" fill="#3B82F6" stroke="#143D24" stroke-width="1.8" stroke-linejoin="round" />
          <line x1="30" y1="33" x2="30" y2="12" stroke="#143D24" stroke-width="2.2" stroke-linecap="round" />
          <path d="M30 12L40 16.5L30 21V12Z" fill="#EF4444" stroke="#143D24" stroke-width="1.8" stroke-linejoin="round" />
        </svg>
      );

    case 'nassau':
      return (
        <svg viewBox="0 0 48 48" fill="none" class={cls}>
          <ellipse cx="24" cy="36" rx="15" ry="6" fill="#258A4D" stroke="#143D24" stroke-width="2" />
          <ellipse cx="24" cy="33.5" rx="14" ry="5.5" fill="#47C476" stroke="#143D24" stroke-width="1.8" />
          <ellipse cx="24" cy="33.5" rx="8" ry="3" fill="#2E9E5B" stroke="#143D24" stroke-width="1.4" />
          <circle cx="24" cy="33.5" r="2.2" fill="#143D24" />
          <line x1="24" y1="33" x2="24" y2="10" stroke="#143D24" stroke-width="2.2" stroke-linecap="round" />
          <path d="M24 10L37 15.5L24 21V10Z" fill="#EF4444" stroke="#143D24" stroke-width="1.8" stroke-linejoin="round" />
        </svg>
      );

    case 'stroke_play':
      return (
        <svg viewBox="0 0 48 48" fill="none" class={cls}>
          <ellipse cx="24" cy="35" rx="15" ry="6" fill="#2E9E5B" stroke="#143D24" stroke-width="2" />
          <ellipse cx="24" cy="33.5" rx="14" ry="5" fill="#47C476" stroke="#143D24" stroke-width="1.8" />
          <line x1="22" y1="33" x2="22" y2="11" stroke="#143D24" stroke-width="2.2" stroke-linecap="round" />
          <path d="M22 11L35 16L22 21V11Z" fill="#EF4444" stroke="#143D24" stroke-width="1.8" stroke-linejoin="round" />
          <circle cx="30.5" cy="33.5" r="3.2" fill="#FFFFFF" stroke="#143D24" stroke-width="1.8" />
        </svg>
      );

    case 'stableford':
    case 'modified_stableford':
    case 'quota':
      return (
        <svg viewBox="0 0 48 48" fill="none" class={cls}>
          <path
            d="M24 7L29.1 17.3L40.5 19L32.2 27L34.2 38.4L24 33L13.8 38.4L15.8 27L7.5 19L18.9 17.3L24 7Z"
            fill={props.type === 'quota' ? '#F5C443' : '#4CC3FF'}
            stroke="#1E3A5F"
            stroke-width="2.2"
            stroke-linejoin="round"
          />
          <path d="M24 13L26.5 18.5" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" opacity="0.7" />
        </svg>
      );

    case 'skins':
      return (
        <svg viewBox="0 0 48 48" fill="none" class={cls}>
          <line x1="11" y1="38" x2="36" y2="12" stroke="#475569" stroke-width="2.5" stroke-linecap="round" />
          <line x1="37" y1="38" x2="12" y2="12" stroke="#475569" stroke-width="2.5" stroke-linecap="round" />
          <path
            d="M19 14H29L27 19C32 21 34 26 33 32C32.5 35.5 29.5 38 24 38C18.5 38 15.5 35.5 15 32C14 26 16 21 21 19L19 14Z"
            fill="#F5C443"
            stroke="#7A5207"
            stroke-width="2"
            stroke-linejoin="round"
          />
          <text x="24" y="32" text-anchor="middle" fill="#166534" font-size="13" font-weight="900">
            $
          </text>
        </svg>
      );

    case 'wolf':
      return (
        <svg viewBox="0 0 64 64" fill="none" class={cls}>
          {/* Pointed ears */}
          <path
            d="M15 28L12 8L26 17Z"
            fill="#64748B"
            stroke="#1E293B"
            stroke-width="2.4"
            stroke-linejoin="round"
          />
          <path
            d="M49 28L52 8L38 17Z"
            fill="#64748B"
            stroke="#1E293B"
            stroke-width="2.4"
            stroke-linejoin="round"
          />
          {/* Inner ear shading */}
          <path d="M16.5 23L15.2 13L23 18.2Z" fill="#CBD5E1" />
          <path d="M47.5 23L48.8 13L41 18.2Z" fill="#CBD5E1" />

          {/* Main head & tufted fur cheeks */}
          <path
            d="M22 16C26 14 38 14 42 16L50 24L54 33L48 37L51 42L43 46L37 54C35 56 29 56 27 54L21 46L13 42L16 37L10 33L14 24L22 16Z"
            fill="#64748B"
            stroke="#1E293B"
            stroke-width="2.4"
            stroke-linejoin="round"
          />

          {/* Crown fur highlight */}
          <path
            d="M27 16L32 23L37 16"
            stroke="#334155"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />

          {/* White/light facial mask & cheeks */}
          <path
            d="M17 34L24 30L28 35H36L40 30L47 34L44 43L37 52C35 54 29 54 27 52L20 43L17 34Z"
            fill="#F1F5F9"
            stroke="#334155"
            stroke-width="1.6"
            stroke-linejoin="round"
          />

          {/* Nose bridge shadow */}
          <path
            d="M28 24L32 28L36 24L35 37H29L28 24Z"
            fill="#94A3B8"
          />

          {/* Fierce brow lines */}
          <path
            d="M18.5 27.5L27 31.5"
            stroke="#0F172A"
            stroke-width="2.4"
            stroke-linecap="round"
          />
          <path
            d="M45.5 27.5L37 31.5"
            stroke="#0F172A"
            stroke-width="2.4"
            stroke-linecap="round"
          />

          {/* Eyes */}
          <path
            d="M19.5 30.5L25.5 32.5L23.5 35.2L19.5 33Z"
            fill="#F5C443"
            stroke="#0F172A"
            stroke-width="1.6"
            stroke-linejoin="round"
          />
          <path
            d="M44.5 30.5L38.5 32.5L40.5 35.2L44.5 33Z"
            fill="#F5C443"
            stroke="#0F172A"
            stroke-width="1.6"
            stroke-linejoin="round"
          />
          <circle cx="23" cy="33" r="1.1" fill="#0F172A" />
          <circle cx="41" cy="33" r="1.1" fill="#0F172A" />

          {/* Snout & nose */}
          <path
            d="M27 40C27 38.3 29.2 37.5 32 37.5C34.8 37.5 37 38.3 37 40C37 41.8 34.4 44.5 32 44.5C29.6 44.5 27 41.8 27 40Z"
            fill="#0F172A"
          />
          <ellipse cx="30.5" cy="39.5" rx="1.6" ry="0.8" fill="#64748B" />

          {/* Mouth & chin line */}
          <path
            d="M32 44.5V48.5M27.5 47.5C29.2 49.5 34.8 49.5 36.5 47.5"
            stroke="#1E293B"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
      );

    case 'banker':
    case 'defender':
      return (
        <svg viewBox="0 0 48 48" fill="none" class={cls}>
          <path
            d="M9 16L16 24L24 12L32 24L39 16L36 35H12L9 16Z"
            fill="#A855F7"
            stroke="#3B0764"
            stroke-width="2.2"
            stroke-linejoin="round"
          />
          <circle cx="24" cy="11" r="2.2" fill="#F5C443" stroke="#3B0764" stroke-width="1.5" />
          <circle cx="9" cy="15" r="2" fill="#F5C443" stroke="#3B0764" stroke-width="1.5" />
          <circle cx="39" cy="15" r="2" fill="#F5C443" stroke="#3B0764" stroke-width="1.5" />
        </svg>
      );

    case 'sixes':
      return (
        <svg viewBox="0 0 48 48" fill="none" class={cls}>
          <circle cx="24" cy="15" r="5" fill="#F8FAFC" stroke="#334155" stroke-width="1.8" />
          <circle cx="19" cy="24" r="5" fill="#F8FAFC" stroke="#334155" stroke-width="1.8" />
          <circle cx="29" cy="24" r="5" fill="#F8FAFC" stroke="#334155" stroke-width="1.8" />
          <circle cx="14" cy="33" r="5" fill="#F8FAFC" stroke="#334155" stroke-width="1.8" />
          <circle cx="24" cy="33" r="5" fill="#F8FAFC" stroke="#334155" stroke-width="1.8" />
          <circle cx="34" cy="33" r="5" fill="#F8FAFC" stroke="#334155" stroke-width="1.8" />
        </svg>
      );

    case 'nines':
    case 'split_sixes':
      return (
        <svg viewBox="0 0 48 48" fill="none" class={cls}>
          <circle cx="24" cy="18" r="6.5" fill="#F8FAFC" stroke="#334155" stroke-width="2" />
          <circle cx="17.5" cy="30" r="6.5" fill="#F8FAFC" stroke="#334155" stroke-width="2" />
          <circle cx="30.5" cy="30" r="6.5" fill="#F8FAFC" stroke="#334155" stroke-width="2" />
        </svg>
      );

    case 'vegas':
      return (
        <svg viewBox="0 0 48 48" fill="none" class={cls}>
          <rect x="8" y="13" width="18" height="18" rx="4" fill="#F5C443" stroke="#7A5207" stroke-width="2" />
          <circle cx="13.5" cy="18.5" r="1.7" fill="#7A5207" />
          <circle cx="20.5" cy="25.5" r="1.7" fill="#7A5207" />
          <rect x="22" y="18" width="18" height="18" rx="4" fill="#FFFDF7" stroke="#1E293B" stroke-width="2" />
          <circle cx="27.5" cy="23.5" r="1.7" fill="#EF4444" />
          <circle cx="31" cy="27" r="1.7" fill="#EF4444" />
          <circle cx="34.5" cy="30.5" r="1.7" fill="#EF4444" />
        </svg>
      );

    case 'scotch':
      return (
        <svg viewBox="0 0 64 64" fill="none" class={cls}>
          {/* Heavy rocks glass body */}
          <path
            d="M15 14H49L45.5 51C45.2 53.5 43.2 55 40.7 55H23.3C20.8 55 18.8 53.5 18.5 51L15 14Z"
            fill="#E2E8F0"
            fill-opacity="0.35"
            stroke="#1E293B"
            stroke-width="2.4"
            stroke-linejoin="round"
          />
          {/* Rich amber whiskey fill */}
          <path
            d="M17.4 29H46.6L44.4 47.5C44.2 49 42.9 50 41.4 50H22.6C21.1 50 19.8 49 19.6 47.5L17.4 29Z"
            fill="#D97706"
          />
          {/* Lighter whiskey top meniscus */}
          <ellipse cx="32" cy="29" rx="14.5" ry="3.2" fill="#F59E0B" stroke="#92400E" stroke-width="1.4" />
          {/* Tilted ice cube */}
          <rect
            x="25"
            y="24"
            width="13"
            height="13"
            rx="2.5"
            transform="rotate(-14 25 24)"
            fill="#F8FAFC"
            fill-opacity="0.85"
            stroke="#64748B"
            stroke-width="1.6"
          />
          {/* Thick glass base */}
          <path
            d="M19.5 49.5H44.5L44 52C43.8 53.2 42.7 54 41.5 54H22.5C21.3 54 20.2 53.2 20 52L19.5 49.5Z"
            fill="#CBD5E1"
            stroke="#1E293B"
            stroke-width="1.6"
            stroke-linejoin="round"
          />
          {/* Top rim ellipse & glass reflection */}
          <ellipse cx="32" cy="14" rx="17" ry="3" fill="#F8FAFC" fill-opacity="0.65" stroke="#1E293B" stroke-width="2.2" />
          <path d="M21 20L22.8 44" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" opacity="0.65" />
        </svg>
      );

    case 'snake':
      return (
        <svg viewBox="0 0 48 48" fill="none" class={cls}>
          <path
            d="M14 34C14 28 34 28 34 22C34 16 18 16 18 12"
            stroke="#22C55E"
            stroke-width="6"
            stroke-linecap="round"
          />
          <path
            d="M14 34C14 28 34 28 34 22C34 16 18 16 18 12"
            stroke="#14532D"
            stroke-width="1.5"
            stroke-linecap="round"
          />
          <circle cx="18" cy="12" r="4" fill="#22C55E" stroke="#14532D" stroke-width="1.8" />
          <circle cx="17" cy="11.5" r="1" fill="#14532D" />
          <path d="M14 12L10 10M14 12L10 14" stroke="#EF4444" stroke-width="1.6" stroke-linecap="round" />
        </svg>
      );

    case 'junk':
    case 'bingo_bango_bongo':
      return (
        <svg viewBox="0 0 48 48" fill="none" class={cls}>
          <circle cx="24" cy="24" r="15" fill="#EF4444" stroke="#7F1D1D" stroke-width="2" />
          <circle cx="24" cy="24" r="10" fill="#FFFFFF" />
          <circle cx="24" cy="24" r="5" fill="#EF4444" />
          <circle cx="24" cy="24" r="2" fill="#F5C443" />
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 48 48" fill="none" class={cls}>
          <ellipse cx="24" cy="35" rx="15" ry="6" fill="#2E9E5B" stroke="#143D24" stroke-width="2" />
          <circle cx="19" cy="29" r="5.5" fill="#FFFFFF" stroke="#143D24" stroke-width="1.8" />
          <circle cx="29" cy="29" r="5.5" fill="#F5C443" stroke="#7A5207" stroke-width="1.8" />
        </svg>
      );
  }
}
