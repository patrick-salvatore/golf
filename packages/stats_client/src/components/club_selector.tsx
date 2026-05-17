import { Accessor, createMemo, For, Show } from 'solid-js';
import {
  DriverIcon,
  WoodIcon,
  HybridIcon,
  IronIcon,
  WedgeIcon,
  PutterIcon,
} from './club_icons';
import { Club } from '~/lib/db';

const getIcon = (type: string) => {
  switch (type.toLowerCase()) {
    case 'driver':  return DriverIcon;
    case 'wood':    return WoodIcon;
    case 'hybrid':  return HybridIcon;
    case 'iron':    return IronIcon;
    case 'wedge':   return WedgeIcon;
    case 'putter':  return PutterIcon;
    default:        return IronIcon;
  }
};

interface ClubSelectorProps {
  clubs: Accessor<Club[]>;
  onClubSelect: (club: Club) => void;
  onClubRemove?: (clubDefinitionId: number) => void;
  clubCounts: Record<number, number>;
}

export const ClubSelector = (props: ClubSelectorProps) => {
  // Sort clubs by clubDefinitionId for a stable, consistent display order
  const sortedClubs = createMemo(() =>
    props.clubs().slice().sort((a, b) => (a.clubDefinitionId ?? 0) - (b.clubDefinitionId ?? 0))
  );

  // Ordered sequence of { name, clubDefinitionId } entries — one entry per usage.
  // clubCounts is keyed by clubDefinitionId.
  const sequence = createMemo(() => {
    const items: { name: string; clubDefinitionId: number }[] = [];
    Object.entries(props.clubCounts).forEach(([defIdStr, count]) => {
      const defId = parseInt(defIdStr, 10);
      const club = props.clubs().find((c) => c.clubDefinitionId === defId);
      if (club) {
        for (let i = 0; i < (count as number); i++) {
          items.push({ name: club.name, clubDefinitionId: defId });
        }
      }
    });
    return items;
  });

  return (
    <>
      {/* Club picker grid — ordered by clubDefinitionId for stable layout */}
      <div class="w-full overflow-x-auto pb-4 scrollbar-hide">
        <div class="flex gap-3 px-1 min-w-min">
          <For each={sortedClubs()}>
            {(club) => {
              const Icon = getIcon(club.type);
              // clubCounts is keyed by clubDefinitionId
              const count = () => props.clubCounts[club.clubDefinitionId!] || 0;
              const isSelected = () => count() > 0;

              return (
                <div class="relative">
                  <button
                    onClick={() => props.onClubSelect(club)}
                    class={`flex flex-col items-center justify-center min-w-[70px] h-[80px] rounded-xl border transition-all active:scale-95 ${
                      isSelected()
                        ? 'bg-emerald-500 text-white border-emerald-400 shadow-lg shadow-emerald-900/40'
                        : 'bg-slate-800 text-slate-400 border-white/5 hover:bg-slate-700 hover:text-white'
                    }`}
                  >
                    <Icon class="w-6 h-6 mb-2" />
                    <span class="text-xs font-bold truncate max-w-[60px]">{club.name}</span>
                  </button>
                </div>
              );
            }}
          </For>
        </div>
      </div>

      {/* Sequence pills — tap to remove one usage */}
      <Show when={sequence().length > 0}>
        <div class="flex items-center flex-wrap gap-y-2 gap-x-1 mt-1">
          <For each={sequence()}>
            {(item, i) => (
              <>
                <button
                  onClick={() => props.onClubRemove?.(item.clubDefinitionId)}
                  class="flex items-center gap-1 bg-slate-700 hover:bg-red-500/20 border border-white/10 hover:border-red-500/40 text-slate-200 hover:text-red-400 text-xs font-semibold px-2.5 py-1 rounded-full transition-all active:scale-95 group"
                  title={`Remove ${item.name}`}
                >
                  {item.name}
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    class="h-3 w-3 text-slate-500 group-hover:text-red-400 transition-colors"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                  >
                    <path
                      fill-rule="evenodd"
                      d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                      clip-rule="evenodd"
                    />
                  </svg>
                </button>
                <Show when={i() < sequence().length - 1}>
                  <span class="text-slate-600 text-xs select-none">→</span>
                </Show>
              </>
            )}
          </For>
        </div>
      </Show>
    </>
  );
};
