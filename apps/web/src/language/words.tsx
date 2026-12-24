'use client';
import type { Language, Messages } from '@caresim/lang';
import { WordsProvider } from '@caresim/ui';
import type { ReactNode } from 'react';
import { IntlProvider, useTranslations } from 'use-intl';

/** Gives a page its language, and the components of packages/ui their words. */
export function Words({
  language,
  messages,
  children,
}: {
  language: Language;
  messages: Messages;
  children: ReactNode;
}) {
  return (
    <IntlProvider locale={language} messages={messages} timeZone="Asia/Kolkata">
      <ComponentWords>{children}</ComponentWords>
    </IntlProvider>
  );
}

function ComponentWords({ children }: { children: ReactNode }) {
  const t = useTranslations('ui');
  return <WordsProvider say={(word, values) => t(word, values)}>{children}</WordsProvider>;
}
