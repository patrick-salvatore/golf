import { type Component, Show } from 'solid-js';
import { useLocation } from '@solidjs/router';
import { pwaStore } from '~/lib/pwa';
import { PlusSquare, Share, X } from '~/components/ui/icons';
import { Card } from '~/components/ui';

const InstallPrompt: Component = () => {
  const { showPrompt, isIOS, closePrompt } = pwaStore;
  const location = useLocation();
  const isCourseCreator = () => location.pathname.startsWith('/courses');

  return (
    <Show when={showPrompt() && !isCourseCreator()}>
      <div class="fixed inset-x-0 bottom-0 z-50 p-4 pb-safe pointer-events-none flex justify-center">
        <Card tone="gold" padding="md" class="w-full max-w-md pointer-events-auto shadow-2xl animate-ch-pop">
          <div class="flex items-start justify-between gap-3 mb-3">
            <div>
              <div class="text-[10px] font-black uppercase tracking-widest text-ch-gold">
                ⛳ Clubhouse App
              </div>
              <h3 class="font-display font-extrabold text-lg text-ch-ink">Add to Home Screen</h3>
              <p class="text-xs text-ch-muted mt-0.5">
                Install Clubhouse for instant offline access on the course.
              </p>
            </div>
            <button
              onClick={closePrompt}
              class="w-8 h-8 rounded-xl bg-ch-raised border border-ch-border text-ch-muted hover:text-ch-ink flex items-center justify-center"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <Show when={isIOS()}>
            <div class="bg-ch-inset rounded-2xl p-3 text-xs text-ch-ink space-y-2 border border-ch-border">
              <div class="flex items-center gap-2">
                <span class="flex items-center justify-center w-6 h-6 bg-ch-gold text-ch-gold-ink rounded-full text-xs font-black shrink-0">
                  1
                </span>
                <span>
                  Tap the <Share class="w-4 h-4 inline mx-1 text-ch-sky" />{' '}
                  <strong>Share</strong> button below.
                </span>
              </div>
              <div class="flex items-center gap-2">
                <span class="flex items-center justify-center w-6 h-6 bg-ch-gold text-ch-gold-ink rounded-full text-xs font-black shrink-0">
                  2
                </span>
                <span>
                  Select <PlusSquare class="w-4 h-4 inline mx-1 text-ch-turf" />{' '}
                  <strong>Add to Home Screen</strong>.
                </span>
              </div>
            </div>
          </Show>
        </Card>
      </div>
    </Show>
  );
};

export default InstallPrompt;
