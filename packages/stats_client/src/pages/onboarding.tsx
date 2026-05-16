import { Show, For, onMount, type JSX } from 'solid-js';
import { createStore } from 'solid-js/store';
import { ClubsLocalStore } from '~/lib/local';
import { useOnboarding } from '~/context/onboarding_provider';
import { ClubDefinition } from '~/lib/db';
import {
  DriverIcon,
  WoodIcon,
  HybridIcon,
  IronIcon,
  WedgeIcon,
  PutterIcon,
} from '../components/club_icons';

const getIcon = (
  type: string,
): ((props: { class?: string }) => JSX.Element) => {
  switch (type) {
    case 'driver':
      return DriverIcon;
    case 'wood':
      return WoodIcon;
    case 'hybrid':
      return HybridIcon;
    case 'iron':
      return IronIcon;
    case 'wedge':
      return WedgeIcon;
    case 'putter':
      return PutterIcon;
    default:
      return IronIcon;
  }
};

type OnboardingState = {
  username: string;
  isSubmitting: boolean;
  error: string;
  selectedClubIds: Set<number>;
  availableClubs: Record<string, ClubDefinition[]>;
  isLoadingClubs: boolean;
};

const Onboarding = () => {
  const { completeOnboarding } = useOnboarding();

  const [state, setState] = createStore<OnboardingState>({
    username: '',
    isSubmitting: false,
    error: '',
    selectedClubIds: new Set(),
    availableClubs: {},
    isLoadingClubs: false,
  });

  // Check if user exists and skip to bag step
  onMount(async () => {
    await loadClubDefinitions();
  });

  const loadClubDefinitions = async () => {
    try {
      setState('isLoadingClubs', true);
      const definitions = await ClubsLocalStore.getClubDefinitionsFromServer();
      // Group by category
      const grouped: Record<string, ClubDefinition[]> = {};
      definitions.forEach((club) => {
        if (!grouped[club.category]) {
          grouped[club.category] = [];
        }
        grouped[club.category].push(club);
      });

      setState('availableClubs', grouped);

      // Set default selections using club definition IDs
      const defaults = new Set<number>();
      definitions.forEach((club) => {
        if (club.default_selected && club.id) {
          defaults.add(club.id);
        }
      });
      setState('selectedClubIds', defaults);
    } catch (e) {
      console.error('Failed to load club definitions:', e);
      setState('error', 'Failed to load club options. Please try again.');
    } finally {
      setState('isLoadingClubs', false);
    }
  };

  const toggleClub = (clubId: number) => {
    const newSet = new Set(state.selectedClubIds);
    if (newSet.has(clubId)) {
      newSet.delete(clubId);
    } else {
      newSet.add(clubId);
    }
    setState('selectedClubIds', newSet);
  };

  const handleBagSubmit = async () => {
    if (state.selectedClubIds.size === 0) {
      setState('error', 'Please select at least one club.');
      return;
    }

    setState('isSubmitting', true);
    setState('error', '');

    try {
      // Convert selected club IDs to array
      const clubDefinitionIds = Array.from(state.selectedClubIds);

      // Create bag on server and sync to IndexedDB
      await ClubsLocalStore.createBag(clubDefinitionIds);

      // Complete onboarding
      completeOnboarding();
    } catch (e) {
      console.error('Failed to create bag:', e);
      setState('error', 'Failed to save your bag. Please try again.');
      setState('isSubmitting', false);
    }
  };

  return (
    <div class="min-h-screen bg-golf-dark flex-col items-center justify-center p-6">
      <header class="mb-8 text-center">
        <h1 class="text-3xl font-bold text-white mb-2">Build Your Bag</h1>
        <p class="text-gray-400">
          Select the clubs you typically carry. You can change this later.
        </p>
      </header>

      <Show when={state.error}>
        <div class="mb-4 bg-red-500/20 border border-red-500/50 text-red-200 p-3 rounded-lg text-sm">
          {state.error}
        </div>
      </Show>

      <Show
        when={!state.isLoadingClubs}
        fallback={
          <div class="flex justify-center py-12">
            <div class="w-8 h-8 border-2 border-white/30 border-t-white rounded-full animate-spin" />
          </div>
        }
      >
        <div class="space-y-6 mb-24 px-10">
          <For each={Object.keys(state.availableClubs)}>
            {(category) => (
              <div>
                <h3 class="text-lg font-semibold text-white mb-3">
                  {category}
                </h3>
                <div class="grid grid-cols-2 gap-3">
                  <For each={state.availableClubs[category]}>
                    {(club) => {
                      const Icon = getIcon(club.type);
                      const isSelected = () =>
                        club.id !== undefined &&
                        state.selectedClubIds.has(club.id);
                      return (
                        <button
                          type="button"
                          onClick={() => club.id && toggleClub(club.id)}
                          classList={{
                            'relative flex flex-col items-center p-4 rounded-xl transition-all duration-200': true,
                            'bg-emerald-600/20 border-2 border-emerald-500 shadow-lg shadow-emerald-500/20':
                              isSelected(),
                            'bg-golf-surface border-2 border-white/10 hover:border-white/20':
                              !isSelected(),
                          }}
                        >
                          <Icon
                            class={
                              isSelected()
                                ? 'w-12 h-12 text-emerald-400'
                                : 'w-12 h-12 text-white/60'
                            }
                          />
                          <span
                            class={
                              isSelected()
                                ? 'mt-2 text-sm font-medium text-white'
                                : 'mt-2 text-sm font-medium text-white/60'
                            }
                          >
                            {club.name}
                          </span>
                          <Show when={isSelected()}>
                            <div class="absolute top-2 right-2 w-5 h-5 bg-emerald-500 rounded-full flex items-center justify-center">
                              <svg
                                class="w-3 h-3 text-white"
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                              >
                                <path
                                  stroke-linecap="round"
                                  stroke-linejoin="round"
                                  stroke-width="3"
                                  d="M5 13l4 4L19 7"
                                />
                              </svg>
                            </div>
                          </Show>
                        </button>
                      );
                    }}
                  </For>
                </div>
              </div>
            )}
          </For>
        </div>

        {/* Fixed bottom bar */}
        <div class="fixed bottom-0 left-0 right-0 bg-golf-surface border-t border-white/10 p-4">
          <div class="max-w-2xl mx-auto">
            <button
              onClick={handleBagSubmit}
              disabled={state.isSubmitting || state.selectedClubIds.size === 0}
              class="w-full btn-primary disabled:opacity-50 flex justify-center items-center"
            >
              <Show
                when={!state.isSubmitting}
                fallback={
                  <div class="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                }
              >
                Complete Setup ({state.selectedClubIds.size}{' '}
                {state.selectedClubIds.size === 1 ? 'club' : 'clubs'})
              </Show>
            </button>
          </div>
        </div>
      </Show>
    </div>
  );
};

export default Onboarding;
