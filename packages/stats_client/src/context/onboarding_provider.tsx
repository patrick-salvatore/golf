import {
  createContext,
  createSignal,
  useContext,
  onMount,
  Show,
  type JSX,
} from 'solid-js';
import { ClubsLocalStore } from '~/lib/local';

interface OnboardingContextValue {
  needsOnboarding: () => boolean;
  isCheckingOnboarding: () => boolean;
  hasClubs: () => boolean;
  completeOnboarding: () => void;
}

const OnboardingContext = createContext<OnboardingContextValue>();

export function useOnboarding() {
  const context = useContext(OnboardingContext);
  if (!context) {
    throw new Error('useOnboarding must be used within OnboardingProvider');
  }
  return context;
}

interface OnboardingProviderProps {
  children: JSX.Element;
  fallback: JSX.Element;
}

export function OnboardingProvider(props: OnboardingProviderProps) {
  const [isCheckingOnboarding, setIsCheckingOnboarding] = createSignal(true);
  const [hasClubs, setHasClubs] = createSignal(false);

  const needsOnboarding = () => !hasClubs();

  const completeOnboarding = () => {
    setHasClubs(true);
  };

  onMount(() => {
    (async () => {
      try {
        const clubs = await ClubsLocalStore.getAll();
        setHasClubs(clubs.length > 0);
      } catch (e) {
        console.error('Error checking onboarding status:', e);
      } finally {
        setIsCheckingOnboarding(false);
      }
    })();
  });

  const value: OnboardingContextValue = {
    needsOnboarding,
    isCheckingOnboarding,
    hasClubs,
    completeOnboarding,
  };

  return (
    <OnboardingContext.Provider value={value}>
      <Show
        when={!isCheckingOnboarding()}
        fallback={
          <div class="min-h-screen bg-golf-dark flex items-center justify-center">
            <div class="w-12 h-12 border-4 border-white/30 border-t-white rounded-full animate-spin" />
          </div>
        }
      >
        <Show when={!needsOnboarding()} fallback={props.fallback}>
          {props.children}
        </Show>
      </Show>
    </OnboardingContext.Provider>
  );
}
