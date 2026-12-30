'use client';
import type { Settings } from '@caresim/contracts';
import { createRegistry } from '@caresim/copilot';
import { type Language, type Messages, READY_LANGUAGES } from '@caresim/lang';
import { ControlListProvider, type LinkProps, LinkProvider } from '@caresim/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import NextLink from 'next/link';
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { createData } from './api/data.ts';
import { HandProvider } from './copilot/hand.tsx';
import { Words } from './language/words.tsx';
import { type Look, lookCookie } from './look.ts';
// The error page, the page that is not found and every layout show this. Here it is loaded once for all of them, and not
// once for each, which was 6.6 KB more on every page.
import './shell/trouble.tsx';

type Wishes = Pick<Settings, 'theme' | 'motion'> & { language: string; keep: boolean };
const Wish = createContext<(wishes: Wishes | undefined) => void>(() => {});
/** Shows the app as this person wants it. "keep" is for one's own phone. Nothing: they left, and a shared phone forgets. */
export const useLook = () => useContext(Wish);

const Routed = (props: LinkProps) => <NextLink {...(props as ComponentProps<typeof NextLink>)} />;
const DARK = '(prefers-color-scheme: dark)';

/** Everything the pages stand on. One of each, for as long as the app is open. */
export function Providers({ look, messages, children }: { look: Look; messages: Messages; children: ReactNode }) {
  const [data] = useState(createData);
  const [list] = useState(createRegistry);
  const [said, setSaid] = useState({ language: look.language, messages });
  const [wishes, setWishes] = useState<Wishes>();

  useEffect(() => {
    const language: Language = READY_LANGUAGES.find((one) => one === wishes?.language) ?? look.language;
    if (language === said.language) return;
    let current = true;
    import('./language/load.ts')
      .then(({ loadMessages }) => loadMessages(language))
      .then((loaded) => {
        if (!current) return;
        document.documentElement.lang = language;
        setSaid({ language, messages: loaded });
      })
      // No connection. The page stays readable in the language it has.
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [wishes?.language, look.language, said.language]);

  useEffect(() => {
    const dark = window.matchMedia(DARK);
    const apply = () => {
      const { theme = 'auto', motion = 'full', keep = false, language } = wishes ?? {};
      const shown = theme === 'auto' ? (dark.matches ? 'evening' : 'day') : theme;
      document.documentElement.dataset.theme = shown;
      document.documentElement.dataset.motion = motion;
      if (!wishes) return;
      const known = READY_LANGUAGES.find((one) => one === language) ?? 'en';
      // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store is missing in some phones' browsers
      document.cookie = lookCookie(keep ? { language: known, theme: shown } : undefined);
    };
    apply();
    dark.addEventListener('change', apply);
    return () => dark.removeEventListener('change', apply);
  }, [wishes]);

  const wish = useCallback(
    (next: Wishes | undefined) => setWishes((before) => next ?? (before?.keep ? before : undefined)),
    [],
  );
  return (
    <QueryClientProvider client={data}>
      <Wish value={wish}>
        <Words language={said.language} messages={said.messages}>
          <LinkProvider link={Routed}>
            <ControlListProvider list={list}>
              <HandProvider registry={list}>{children}</HandProvider>
            </ControlListProvider>
          </LinkProvider>
        </Words>
      </Wish>
    </QueryClientProvider>
  );
}
