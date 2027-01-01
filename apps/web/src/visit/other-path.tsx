'use client';
import type { Debrief } from '@caresim/contracts';
import { control } from '@caresim/copilot';
import { ArrowLeftIcon, Button, type Flower, Garland, NoBetterPath, PathNotTaken } from '@caresim/ui';
import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { useFocus } from './moments.ts';
import type { Attempt } from './visit.ts';

type Path = NonNullable<Debrief['pathNotTaken']>;
export type PathMoment = Extract<Path, { moments: unknown }>['moments'][number];

const went = (from: number, to: number) => (to > from ? 'rose' : to < from ? 'fell' : 'same');
/** The flower that this turn would have had. */
export const flowerThen = ({ trustBefore, trustCould }: PathMoment): Flower =>
  ({ rose: 'bloom', fell: 'droop', same: 'half' })[went(trustBefore, trustCould)] as Flower;

const bold = (words: ReactNode) => <b>{words}</b>;
/** With the engine's real numbers: what trust did, or what it would have done. `could`: the word the sentence begins with. */
export function TrustWent({ moment, could }: { moment: PathMoment; could?: 'it' | 'trust' }) {
  const t = useTranslations('path');
  const { trustBefore: from, trustAfter, trustCould } = moment;
  const to = could ? trustCould : trustAfter;
  const numbers = { how: went(from, to), from, to, b: bold };
  return could ? t.rich('trustCould', { ...numbers, as: could }) : t.rich('trust', numbers);
}

/** How many good steps the main ending was away. Only with real numbers, and only if they differ. */
function Steps({ moment: { stepsAfter: after, stepsCould: could } }: { moment: PathMoment }) {
  const t = useTranslations('path');
  if (could === undefined || (after !== undefined && could >= after)) return null;
  return after === undefined ? t('onlyThen', { could }) : t('nearer', { could, after });
}

/** The same moment with the better choice, beside what happened (screen PathNotTaken). */
export function OtherPath({ attempt, path, onBack }: { attempt: Attempt; path: Path; onBack: () => void }) {
  const t = useTranslations('path');
  const yours = useTranslations('ui.path')('yours');
  const heading = useFocus();
  const { garland = [], language } = attempt;
  const moments = 'moments' in path ? path.moments : [];
  const [first] = moments;
  const title = first?.betterText;
  return (
    <div className="feedback">
      <div>
        <Button
          control={control('path.back')}
          kind="paper"
          icon={ArrowLeftIcon}
          iconOnly
          label={t('back')}
          onClick={onBack}
        />
      </div>
      <h1 ref={heading} tabIndex={-1} className="title" lang={title === undefined ? undefined : language}>
        {title ?? t('title')}
      </h1>
      {'nothingBetter' in path && (
        <>
          <Garland flowers={garland} label={yours} drawing />
          <NoBetterPath />
        </>
      )}
      {moments.map((moment, i) => (
        <section key={moment.turn} className="feedback-part">
          {i > 0 && (
            <h2 className="title" lang={moment.betterText === undefined ? undefined : language}>
              {moment.betterText ?? t('title')}
            </h2>
          )}
          <PathNotTaken
            turn={moment.turn}
            yours={{
              label: t('happened'),
              flowers: garland.slice(0, moment.turn),
              children: (
                <>
                  <span lang={language}>{moment.didText}</span>. <TrustWent moment={moment} />
                </>
              ),
            }}
            better={{
              label: t('could'),
              flowers: [...garland.slice(0, moment.turn - 1), flowerThen(moment)],
              children: (
                <>
                  <TrustWent moment={moment} could="trust" /> <Steps moment={moment} />
                </>
              ),
            }}
          />
        </section>
      ))}
      <p className="small soft">{t('source')}</p>
    </div>
  );
}
