import { createSignal, Show } from 'solid-js';
import * as userApi from '../api/users';
import { UsersLocalStore, ClubsLocalStore } from '~/lib/local';
import { AxiosError } from 'axios';
import { AlertBanner, Button, Card, Input, ThemeToggle } from '~/components/ui';

const Login = () => {
  const [username, setUsername] = createSignal('');
  const [isSubmitting, setIsSubmitting] = createSignal(false);
  const [error, setError] = createSignal('');

  const handleUserSubmit = async (e: Event) => {
    e.preventDefault();
    if (!username()) return;
    setIsSubmitting(true);
    setError('');

    try {
      const response = await userApi.createUser(username());
      const user = response.data;
      await UsersLocalStore.saveUser(user);

      try {
        await ClubsLocalStore.fetchFromServer();
      } catch (e) {
        console.error('Failed to sync bag on login', e);
      }

      window.location.reload();
    } catch (err) {
      console.error(err);
      const axiosError = err as AxiosError<{ errors?: { username?: string[] } }>;
      if (axiosError.response?.data?.errors?.username) {
        setError(`Username ${axiosError.response.data.errors.username[0]}`);
      } else {
        setError('Error connecting to server.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div class="min-h-screen flex flex-col items-center justify-center p-6 relative">
      <div class="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <div class="w-full max-w-md space-y-6">
        <header class="text-center space-y-3">
          <div class="w-16 h-16 mx-auto rounded-2xl bg-ch-gold border-[2px] border-ch-gold-deep border-b-[5px] flex items-center justify-center text-ch-gold-ink shadow-xl">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.6"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="w-8 h-8"
            >
              <path d="M5 21V4l12 4-12 4" />
              <circle cx="15" cy="18" r="3" />
            </svg>
          </div>
          <div>
            <div class="text-[11px] font-black uppercase tracking-widest text-ch-gold">
              Welcome to the 1st Tee
            </div>
            <h1 class="font-display text-4xl font-extrabold text-ch-ink tracking-tight mt-0.5">
              Clubhouse
            </h1>
            <p class="text-sm text-ch-muted mt-1">
              Money games, side bets, stats &amp; GPS caddy — all in one arcade-sharp golf companion.
            </p>
          </div>
        </header>

        <Card tone="gold" padding="lg">
          <form onSubmit={handleUserSubmit} class="space-y-4">
            <Show when={error()}>
              <AlertBanner tone="coral" icon="🚨" description={error()} />
            </Show>

            <Input
              label="Player Username"
              type="text"
              value={username()}
              onInput={(e) =>
                setUsername(e.currentTarget.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
              }
              onKeyDown={(e) => e.key === ' ' && e.preventDefault()}
              placeholder="tiger_woods"
              helper="Letters, numbers, and underscores only."
              required
            />

            <Button
              type="submit"
              variant="gold"
              size="lg"
              fullWidth
              loading={isSubmitting()}
              disabled={!username()}
            >
              ⛳ Enter Clubhouse
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
};

export default Login;
