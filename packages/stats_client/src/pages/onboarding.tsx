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
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  PageHeader,
  PageShell,
  SectionHeader,
} from '~/components/ui';

const getIcon = (type: string): ((props: { class?: string }) => JSX.Element) => {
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
  isSubmitting: boolean;
  error: string;
  selectedClubIds: Set<number>;
  availableClubs: Record<string, ClubDefinition[]>;
  isLoadingClubs: boolean;
};

const Onboarding = () => {
  const { completeOnboarding } = useOnboarding();

  const [state, setState] = createStore<OnboardingState>({
    isSubmitting: false,
    error: '',
    selectedClubIds: new Set(),
    availableClubs: {},
    isLoadingClubs: false,
  });

  onMount(async () => {
    try {
      setState('isLoadingClubs', true);
      const definitions = await ClubsLocalStore.getClubDefinitionsFromServer();
      const grouped: Record<string, ClubDefinition[]> = {};
      definitions.forEach((club) => {
        if (!grouped[club.category]) grouped[club.category] = [];
        grouped[club.category].push(club);
      });
      setState('availableClubs', grouped);

      const defaults = new Set<number>();
      definitions.forEach((club) => {
        if (club.default_selected && club.id) defaults.add(club.id);
      });
      setState('selectedClubIds', defaults);
    } catch (e) {
      console.error('Failed to load club definitions:', e);
      setState('error', 'Failed to load club options. Please try again.');
    } finally {
      setState('isLoadingClubs', false);
    }
  });

  const toggleClub = (clubId: number) => {
    const newSet = new Set(state.selectedClubIds);
    if (newSet.has(clubId)) newSet.delete(clubId);
    else newSet.add(clubId);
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
      await ClubsLocalStore.createBag(Array.from(state.selectedClubIds));
      completeOnboarding();
    } catch (e) {
      console.error('Failed to create bag:', e);
      setState('error', 'Failed to save your bag. Please try again.');
      setState('isSubmitting', false);
    }
  };

  return (
    <PageShell size="sm" paddedBottom>
      <PageHeader
        centered
        eyebrow="Golf Stats Setup"
        eyebrowTone="turf"
        title="Build Your Bag"
        subtitle="Select the clubs you carry so Golf Stats tracks your distances accurately."
      />

      <Show when={state.error}>
        <AlertBanner tone="coral" icon="🚨" description={state.error} />
      </Show>

      <Show
        when={!state.isLoadingClubs}
        fallback={
          <div class="flex justify-center py-12">
            <div class="w-8 h-8 border-2 border-ch-turf border-t-transparent rounded-full animate-spin" />
          </div>
        }
      >
        <div class="space-y-6">
          <For each={Object.keys(state.availableClubs)}>
            {(category) => (
              <section class="space-y-2.5">
                <SectionHeader
                  title={category}
                  tone="turf"
                  rightSlot={
                    <Badge tone="muted" size="xs">
                      {state.availableClubs[category].length}
                    </Badge>
                  }
                />
                <div class="grid grid-cols-2 gap-2.5">
                  <For each={state.availableClubs[category]}>
                    {(club) => {
                      const Icon = getIcon(club.type);
                      const isSelected = () =>
                        club.id !== undefined && state.selectedClubIds.has(club.id);
                      return (
                        <Card
                          tone={isSelected() ? 'turf' : 'default'}
                          padding="md"
                          interactive
                          onClick={() => club.id && toggleClub(club.id)}
                          class="relative flex flex-col items-center gap-2 text-center"
                        >
                          <div
                            class={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                              isSelected()
                                ? 'bg-ch-turf text-ch-turf-ink'
                                : 'bg-ch-raised text-ch-muted'
                            }`}
                          >
                            <Icon class="w-7 h-7" />
                          </div>
                          <span
                            class={`font-display font-bold text-sm ${
                              isSelected() ? 'text-ch-ink' : 'text-ch-muted'
                            }`}
                          >
                            {club.name}
                          </span>
                          <Show when={isSelected()}>
                            <span class="absolute top-2.5 right-2.5 w-5 h-5 rounded-full bg-ch-turf text-ch-turf-ink text-[10px] font-black flex items-center justify-center">
                              ✓
                            </span>
                          </Show>
                        </Card>
                      );
                    }}
                  </For>
                </div>
              </section>
            )}
          </For>
        </div>

        <div class="fixed bottom-0 inset-x-0 z-40 bg-ch-surface/95 backdrop-blur-md border-t-[1.5px] border-ch-border p-3">
          <div class="max-w-md mx-auto">
            <Button
              variant="turf"
              size="lg"
              fullWidth
              loading={state.isSubmitting}
              disabled={state.selectedClubIds.size === 0}
              onClick={handleBagSubmit}
            >
              Complete Bag Setup ({state.selectedClubIds.size}{' '}
              {state.selectedClubIds.size === 1 ? 'club' : 'clubs'})
            </Button>
          </div>
        </div>
      </Show>
    </PageShell>
  );
};

export default Onboarding;
