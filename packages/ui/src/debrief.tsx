'use client';
import { Button } from './button.tsx';
import type { Control } from './controls.tsx';
import { UserRoundCheckIcon } from './icons.ts';
import { useWords } from './words.tsx';

interface Act {
  control: Control;
  onPress: () => void;
}
export interface DebriefPointProps {
  /** What the person did, in four words or fewer. Never what they are. */
  title: string;
  /** Of the title and the reason. */
  lang?: string | undefined;
  said: { words: string; lang: string };
  /** A line to say, or in plain words what to do. Left out if there is neither. */
  better?: { words: string; lang: string; isLine: boolean } | undefined;
  /** Why it mattered to him. */
  why: string;
  /** "Reviewed by Kavita". Left out until a trainer has reviewed it; then the point says so. */
  reviewed?: string | undefined;
  again?: Act | undefined;
  /** Once somebody has disagreed, `disagreed` stands in its place. */
  disagree?: Act | undefined;
  disagreed?: string | undefined;
}

/** One thing to work on. At most three on a debrief. */
export function DebriefPoint(props: DebriefPointProps) {
  const { title, said, better, why, lang, reviewed, again, disagree, disagreed } = props;
  const say = useWords();
  return (
    <article className="paper point">
      <h3 className="heading" lang={lang}>
        {title}
      </h3>
      <dl className="said">
        <dt>{say('debrief.said')}</dt>
        <dd className="quote" lang={said.lang}>
          {said.words}
        </dd>
        {better && (
          <>
            <dt>{say('debrief.try')}</dt>
            <dd className={better.isLine ? 'quote' : 'todo'} lang={better.lang}>
              <span className="better">{better.words}</span>
            </dd>
          </>
        )}
      </dl>
      <p lang={lang}>{why}</p>
      <p className="reviewed">
        <UserRoundCheckIcon />
        {reviewed ?? say('debrief.notReviewed')}
      </p>
      <div className="point-acts">
        {again && <Button control={again.control} kind="paper" label={say('debrief.again')} onClick={again.onPress} />}
        {disagree && !disagreed && (
          <Button control={disagree.control} kind="text" label={say('debrief.disagree')} onClick={disagree.onPress} />
        )}
        {/* There from the start, so that a screen reader notices when words arrive in it. */}
        <p role="status">{disagreed}</p>
      </div>
    </article>
  );
}
