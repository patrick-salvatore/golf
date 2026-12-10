import { createStore } from 'solid-js/store';
import { For, Show, onMount, type JSX } from 'solid-js';
import { useNavigate, useLocation } from '@solidjs/router';
import { ClubsLocalStore } from '~/lib/local';
import {
  DriverIcon,
  WoodIcon,
  HybridIcon,
  IronIcon,
  WedgeIcon,
  PutterIcon,
} from '../components/club_icons';
import { ClubDefinition } from '~/lib/db';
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

type BagStore = {
  isLoading: boolean;
  selectedClubIds: Set<number>;
  availableClubs: Record<string, ClubDefinition[]>;
  isSubmitting: boolean;
  error: string;
};

const Bag = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [bagStore, setBagStore] = createStore<BagStore>({
    isLoading: false,
    selectedClubIds: new Set(),
    availableClubs: {},
    isSubmitting: false,
    error: '',
  });

  const isEditMode = () =>
    location.pathname === '/bag' || location.pathname === '/stats/bag';

  onMount(async () => {
    try {
      setBagStore('isLoading', true);
      const currentClubs = await ClubsLocalStore.getAll();
      const definitions = await ClubsLocalStore.getClubDefinitions();

      if (!isEditMode() && currentClubs.length > 0) {
        navigate('/stats', { replace: true });
        return;
      }

      if (currentClubs.length > 0) {
        const existingSet = new Set<number>();
        currentClubs.forEach((club) => {
          if (club.clubDefinitionId) existingSet.add(club.clubDefinitionId);
        });
        setBagStore('selectedClubIds', existingSet);
      } else {
        const defaults = new Set<number>();
        definitions.forEach((club) => {
          if (club.default_selected && club.id) defaults.add(club.id);
        });
        setBagStore('selectedClubIds', defaults);
      }

      const grouped = definitions.reduce(
        (acc, def) => {
          if (!acc[def.category]) acc[def.category] = [];
          acc[def.category].push(def);
          return acc;
        },
        {} as Record<string, ClubDefinition[]>,
      );
      setBagStore('availableClubs', grouped);
    } catch (e) {
      console.error('Failed to load club definitions', e);
      setBagStore('error', 'Failed to load club options. Please refresh.');
    } finally {
      setBagStore('isLoading', false);
    }
  });

  const toggleClub = (clubId: number) => {
    const current = new Set(bagStore.selectedClubIds);
    if (current.has(clubId)) current.delete(clubId);
    else current.add(clubId);
    setBagStore('selectedClubIds', current);
  };

  const handleSubmit = async () => {
    setBagStore('isSubmitting', true);
    const clubDefinitionIds = Array.from(bagStore.selectedClubIds);

    try {
      if (isEditMode()) await ClubsLocalStore.updateBag(clubDefinitionIds);
      else await ClubsLocalStore.createBag(clubDefinitionIds);
      navigate('/stats', { replace: true });
    } catch (error) {
      console.error('Failed to save bag', error);
      setBagStore('error', 'Something went wrong saving your bag. Please try again.');
    } finally {
      setBagStore('isSubmitting', false);
    }
  };

  return (
    <PageShell size="sm" paddedBottom>
      <PageHeader
        backHref="/stats"
        eyebrow="Equipment"
        eyebrowTone="turf"
        title={isEditMode() ? 'My Golf Bag' : 'Build Your Bag'}
        subtitle="Pick the clubs you carry for accurate shot & distance tracking"
        rightSlot={
          <Badge tone="turf" size="sm" mono>
            {bagStore.selectedClubIds.size} clubs
          </Badge>
        }
      />

      <Show when={bagStore.isLoading}>
        <div class="flex justify-center p-10">
          <div class="w-8 h-8 border-2 border-ch-turf border-t-transparent rounded-full animate-spin" />
        </div>
      </Show>

      <div class="space-y-6">
        <For each={Object.entries(bagStore.availableClubs)}>
          {([category, clubs]) => (
            <section class="space-y-2.5">
              <SectionHeader title={category} tone="turf" />
              <div class="grid grid-cols-2 gap-2.5">
                <For each={clubs}>
                  {(club) => {
                    const Icon = getIcon(club.type);
                    const isSelected = () =>
                      club.id !== undefined && bagStore.selectedClubIds.has(club.id);
                    return (
                      <Card
                        tone={isSelected() ? 'turf' : 'default'}
                        padding="md"
                        interactive
                        onClick={() => club.id && toggleClub(club.id)}
                        class="relative flex flex-col items-center gap-2.5 text-center"
                      >
                        <div
                          class={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${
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

      {/* Floating Save Bar */}
      <div class="fixed bottom-0 inset-x-0 z-40 bg-ch-surface/95 backdrop-blur-md border-t-[1.5px] border-ch-border p-3">
        <div class="max-w-md mx-auto space-y-2">
          <Show when={bagStore.error}>
            <AlertBanner tone="coral" icon="🚨" description={bagStore.error} />
          </Show>
          <Button
            variant="turf"
            size="lg"
            fullWidth
            loading={bagStore.isSubmitting}
            disabled={bagStore.selectedClubIds.size === 0}
            onClick={handleSubmit}
          >
            {isEditMode() ? 'Update Bag' : 'Save Bag'} ({bagStore.selectedClubIds.size} clubs)
          </Button>
        </div>
      </div>
    </PageShell>
  );
};

export default Bag;
