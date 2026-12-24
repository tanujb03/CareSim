import { LANGUAGES, loadMessages } from '@caresim/lang';
import { Words } from '../../../language/words.tsx';
import { Examples } from './examples.tsx';

/** /dev/components?theme=evening&lang=mr&group=Working. Only in development: next.config.ts leaves it out of the built app. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { theme, lang, group } = await searchParams;
  const language = LANGUAGES.find((l) => l === lang) ?? 'en';
  return (
    <Words language={language} messages={await loadMessages(language)}>
      <Examples theme={theme === 'evening' ? 'evening' : 'day'} language={language} only={group} />
    </Words>
  );
}
