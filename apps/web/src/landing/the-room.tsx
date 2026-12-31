'use client';
import downPhone from '@caresim/scene/stills/3-looks_up--looks_down-whole-phone.webp';
import downWide from '@caresim/scene/stills/3-looks_up--looks_down-wide.webp';
import upPhone from '@caresim/scene/stills/3-looks_up-whole-phone.webp';
import upWide from '@caresim/scene/stills/3-looks_up-wide.webp';
import { useReducedMotion } from '@caresim/ui';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import type { Moment } from './replies.ts';

const Room = lazy(() => import('@caresim/scene').then(({ Room }) => ({ default: Room })));

/** Where the room changes from an upright picture to a wide one, as the moving room does: about as wide as high. */
const WIDE = '(min-aspect-ratio: 5/6)';

type StillProps = { phone: { src: string }; wide: { src: string }; className: string; alt: string; first?: boolean };
function Still({ phone, wide, className, alt, first = false }: StillProps) {
  return (
    <picture>
      <source media={WIDE} srcSet={wide.src} />
      <img src={phone.src} className={className} alt={alt} fetchPriority={first ? 'high' : 'auto'} />
    </picture>
  );
}

type TheRoomProps = {
  now: Moment;
  turn: number;
  isBeside: boolean;
  /** Somebody has spoken to him, and stands as near as on a visit. Before that an upright screen shows the whole room. */
  isNear: boolean;
};

/**
 * First two finished pictures, sent with the page: he looks down, and then up. They need no script. The moving room comes
 * when everything else is there, and is shown once it looks the same.
 */
export function TheRoom({ now, turn, isBeside, isNear }: TheRoomProps) {
  const t = useTranslations('landing');
  const quiet = useReducedMotion();
  const mayLoad = useQuietMoment() || isNear;
  const [covered, setCovered] = useState(false);
  return (
    <div className="landing-room">
      <div className="landing-light">
        <div hidden={covered}>
          <Still phone={downPhone} wide={downWide} className="landing-still" alt="" />
          <Still phone={upPhone} wide={upWide} className="landing-still landing-up" alt={t('room')} first />
        </div>
        {mayLoad && (
          <Suspense fallback={null}>
            <div className="landing-moving" data-covered={covered || undefined}>
              <Room
                warmth={warmthOf(now.mood)}
                cue={now.cue}
                turn={turn}
                describe={now.description}
                level={quiet ? 'low' : 'auto'}
                beside={isBeside}
                whole={!isNear}
                onCovered={() => setCovered(true)}
              />
            </div>
          </Suspense>
        )}
      </div>
    </div>
  );
}

/** As packages/scene counts it. It is not taken from there, because the room comes later than this page. */
export const warmthOf = (mood: number): number => (mood - 1) / 4;

/** The page has everything it asked for, and the browser has nothing to do. */
function useQuietMoment(): boolean {
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    const now = () => setQuiet(true);
    // Safari has no such call. Then a moment later has to do.
    const soon = () => ('requestIdleCallback' in window ? window.requestIdleCallback(now) : setTimeout(now));
    if (document.readyState === 'complete') soon();
    else window.addEventListener('load', soon, { once: true });
    return () => window.removeEventListener('load', soon);
  }, []);
  return quiet;
}
