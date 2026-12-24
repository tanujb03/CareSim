'use client';
import type { Language } from '@caresim/lang';
import { ToastProvider } from '@caresim/ui';
import { type ReactNode, useLayoutEffect, useState } from 'react';
import { useLook } from '../../../providers.tsx';
import { COPILOT, ENTERING, PAGES, PRESSING, PROGRESS, SPEAKING, TELLING, WORKING } from './samples.tsx';

export type Sample = [name: string, example: ReactNode];

const GROUPS: { name: string; ground: string; samples: Sample[] }[] = [
  { name: 'Pressing', ground: 'wall', samples: PRESSING },
  { name: 'Entering', ground: 'wall', samples: ENTERING },
  { name: 'Speaking', ground: 'wall', samples: SPEAKING },
  { name: 'Progress', ground: 'wall', samples: PROGRESS },
  { name: 'Working', ground: 'wall-soft work', samples: WORKING },
  { name: 'Copilot', ground: 'wall', samples: COPILOT },
  { name: 'Telling', ground: 'wall', samples: TELLING },
  { name: 'Pages', ground: 'wall-soft work', samples: PAGES },
];

/** Every component in every state, with made-up content. */
export function Examples(props: { theme: string; language: Language; only: string | undefined }) {
  const { theme, language, only } = props;
  const [ready, setReady] = useState(false);
  const look = useLook();
  // On the root, as in the app, so that dialogs and menus get them too.
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = language;
    // The app's own frame follows the phone unless somebody has chosen.
    look({ theme: theme === 'evening' ? 'evening' : 'day', language, motion: 'full', keep: false });
    setReady(true);
  }, [theme, language, look]);
  return (
    <ToastProvider>
      <main data-ready={ready}>
        {GROUPS.filter((g) => !only || g.name === only).map((group) => (
          <section key={group.name} id={group.name} className={`${group.ground} px-4 py-6`}>
            <h1 className="title mb-6">{group.name}</h1>
            <div className="grid grid-cols-1 gap-12">
              {group.samples.map(([name, example]) => (
                <div key={name} id={name} className="min-w-0">
                  <h2 className="small soft mb-3">{name}</h2>
                  {example}
                </div>
              ))}
            </div>
          </section>
        ))}
      </main>
    </ToastProvider>
  );
}
