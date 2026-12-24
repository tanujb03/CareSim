'use client';
import { Button } from './button.tsx';
import type { Control } from './controls.tsx';
import { UserRoundCheckIcon } from './icons.ts';
import { useWords } from './words.tsx';

export interface DebriefPointProps {
  /** What the person did, in four words or fewer. Never what they are. */
  title: string;
  said: { words: string; lang: string };
  better: { words: string; lang: string };
  /** Why it mattered to him. */
  why: string;
  /** "Reviewed by Kavita". Left out until a trainer has reviewed it; then the point says so. */
  reviewed?: string;
  controls: { again: Control; disagree: Control };
  onAgain: () => void;
  onDisagree: () => void;
}

/** One thing to work on. At most three on a debrief. */
export function DebriefPoint(props: DebriefPointProps) {
  const { title, said, better, why, reviewed, controls, onAgain, onDisagree } = props;
  const say = useWords();
  return (
    <article className="paper point">
      <h3 className="heading">{title}</h3>
      <dl className="said">
        <dt>{say('debrief.said')}</dt>
        <dd className="quote" lang={said.lang}>
          {said.words}
        </dd>
        <dt>{say('debrief.try')}</dt>
        <dd className="quote" lang={better.lang}>
          <span className="better">{better.words}</span>
        </dd>
      </dl>
      <p>{why}</p>
      <p className="reviewed">
        <UserRoundCheckIcon />
        {reviewed ?? say('debrief.notReviewed')}
      </p>
      <div className="point-acts">
        <Button control={controls.again} kind="paper" label={say('debrief.again')} onClick={onAgain} />
        <Button control={controls.disagree} kind="text" label={say('debrief.disagree')} onClick={onDisagree} />
      </div>
    </article>
  );
}
