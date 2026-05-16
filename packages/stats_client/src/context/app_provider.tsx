import {
  createContext,
  useContext,
  type Accessor,
  createSignal,
  onMount,
  onCleanup,
  createMemo,
  type JSX,
} from 'solid-js';
import {
  useRounds,
  useClubs,
  useMutations,
  type LocalRound,
  type LocalClub,
} from '~/lib/reactive';
import {
  RoundsLocalStore,
  ClubsLocalStore,
  syncPending,
  isOnline,
} from '~/lib/local';

export function AppProvider(props: { children: JSX.Element }) {
  const rounds = useRounds.all();
  const clubs  = useClubs.all();
  const mutations = useMutations();

  const [online, setOnline] = createSignal(isOnline());

  onMount(async () => {
    const handleOnline = async () => {
      setOnline(true);
      console.log('[AppProvider] Online — syncing...');
      await bootstrap();
    };

    const handleOffline = () => {
      setOnline(false);
      console.log('[AppProvider] Offline — using local data only');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    onCleanup(() => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    });

    if (!online()) {
      console.log('[AppProvider] Starting offline — skipping sync');
      return;
    }

    await bootstrap();
  });

  async function bootstrap() {
    try {
      // 1. Push any local changes that haven't reached the server yet
      await syncPending();
      // 2. Pull fresh server state (skip records with notSynced:true)
      await Promise.all([
        RoundsLocalStore.fetchFromServer(),
        ClubsLocalStore.fetchFromServer(),
      ]);
    } catch (e) {
      console.error('[AppProvider] Bootstrap sync failed:', e);
    }
  }

  const pastRounds = createMemo(() =>
    rounds.filter((r): r is LocalRound & { id: number } =>
      r.id !== undefined && !!r.endedAt,
    ),
  );

  const activeRound = createMemo(() =>
    rounds.find((r) => r.active === true),
  );

  return (
    <RoundContext.Provider
      value={{ rounds: () => rounds, pastRounds, clubs: () => clubs, activeRound, mutations }}
    >
      {props.children}
    </RoundContext.Provider>
  );
}

interface AppContextValue {
  pastRounds: Accessor<LocalRound[]>;
  rounds: Accessor<LocalRound[]>;
  clubs: Accessor<LocalClub[]>;
  activeRound: Accessor<LocalRound | undefined>;
  mutations: ReturnType<typeof useMutations>;
}

export const RoundContext = createContext<AppContextValue>();

export function useAppContext() {
  const context = useContext(RoundContext);
  if (!context) throw new Error('useAppContext must be used within AppProvider');
  return context;
}
