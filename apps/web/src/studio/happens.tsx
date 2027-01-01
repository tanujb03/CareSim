'use client';
import { control } from '@caresim/copilot/studio';
import { Button, MapFrame } from '@caresim/ui';
import { type RefObject, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useStudio } from './frame.tsx';
import { useEventName } from './names.ts';
import { replay, stopsOf } from './watch.ts';

/** How long one step stays, so that it can be read. */
const STEP = 1400;
// The map's own units. The places stand one below the other, by turns to the left and to the right.
const [LEFT, RIGHT, WIDTH, TOP, DOWN, HEIGHT] = [12, 96, 144, 18, 110, 52];
const topOf = (at: number) => TOP + at * DOWN;
const middleOf = (at: number) => (at % 2 === 0 ? LEFT : RIGHT) + WIDTH / 2;

type HappensProps = { path: readonly string[]; heading: RefObject<HTMLHeadingElement | null> };

/** "Watch it happen": the places that the shortest way to a fault goes through, and its steps one after the other. */
export function Happens({ path, heading }: HappensProps) {
  const t = useTranslations('studio.checking');
  const { content } = useStudio();
  const eventName = useEventName();
  const moments = useMemo(() => replay(content, path) ?? [], [content, path]);
  const stops = stopsOf(moments);
  /** Nothing: it has not been played yet. */
  const [step, setStep] = useState<number>();
  const isPlaying = step !== undefined && step < path.length;
  useEffect(() => {
    if (!isPlaying) return;
    const timer = setTimeout(() => setStep(step + 1), STEP);
    return () => clearTimeout(timer);
  }, [isPlaying, step]);
  const nameOf = ({ id, isEnding }: { id: string; isEnding: boolean }) => {
    const { stages, endings } = content.text.en ?? {};
    return (isEnding ? endings : stages)?.[id]?.name ?? id.replaceAll('_', ' ');
  };
  const here = step === undefined ? undefined : stops.findLastIndex(({ from }) => from <= step);
  const now = step === undefined ? undefined : moments[step];
  const [first] = stops;
  return (
    <div className="grid justify-items-start gap-3">
      <h2 ref={heading} tabIndex={-1} className="heading">
        {t('watch')}
      </h2>
      <div className="w-full">
        <MapFrame
          label={t('watch')}
          height={topOf(stops.length - 1) + HEIGHT + 2 * TOP}
          lines={stops.slice(1).map(({ id }, at) => ({
            id: `${at}.${id}`,
            d: `M ${middleOf(at)} ${topOf(at) + HEIGHT} C ${middleOf(at)} ${topOf(at + 1)}, ${middleOf(at + 1)} ${topOf(at) + HEIGHT}, ${middleOf(at + 1)} ${topOf(at + 1)}`,
            wrong: at === stops.length - 2,
          }))}
        >
          {stops.map((stop, at) => (
            <div
              key={`${at}.${stop.id}`}
              className={[
                'stage absolute',
                stop.isEnding ? 'stage--end' : '',
                at === here ? 'is-on' : '',
                at === stops.length - 1 ? 'is-wrong' : '',
              ].join(' ')}
              style={{ left: at % 2 === 0 ? LEFT : RIGHT, top: topOf(at), width: WIDTH }}
            >
              <b>{nameOf(stop)}</b>
            </div>
          ))}
        </MapFrame>
      </div>
      <Button
        control={control('studio.play')}
        kind="paper"
        label={isPlaying ? t('stop') : t('play', { count: path.length })}
        onClick={() => setStep(isPlaying ? undefined : 0)}
      />
      <p role="status" className="small empty:hidden">
        {now && step === 0 && first && t('begins', { name: nameOf(first) })}
        {now?.event && step !== undefined && t('step', { n: step, count: path.length, event: eventName(now.event) })}
        {now?.trust !== undefined && ` ${t('trust', { n: now.trust })}`}
      </p>
    </div>
  );
}
