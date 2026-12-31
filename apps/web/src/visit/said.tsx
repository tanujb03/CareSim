'use client';
import { SpokenLine } from '@caresim/ui';
import { useTranslations } from 'use-intl';
import { nameOf } from './scene.ts';
import type { Attempt } from './visit.ts';

/** What the trainee said, and the answer to it. */
export function Exchange({
  attempt,
  text,
  reply,
}: { attempt: Attempt } & Pick<Attempt['turns'][number], 'text' | 'reply'>) {
  return (
    <>
      {text && (
        <p className="mine" lang={attempt.language}>
          {text}
        </p>
      )}
      {reply && <SpokenLine who={nameOf(attempt, reply.by)} words={reply.text} lang={reply.language} />}
    </>
  );
}

/** What was said, from the door on. */
export function Said({ attempt }: { attempt: Attempt }) {
  const t = useTranslations('ui.path');
  const { turns, language, opening } = attempt;
  return (
    <section className="grid max-w-[var(--width-text)] gap-4">
      <h2 className="heading">{t('yours')}</h2>
      <SpokenLine who={nameOf(attempt)} words={opening.text} lang={language} />
      <ol className="grid gap-4">
        {turns.map(({ turnId, text, reply }) => (
          <li key={turnId} className="grid gap-4">
            <Exchange attempt={attempt} text={text} reply={reply} />
          </li>
        ))}
      </ol>
    </section>
  );
}
