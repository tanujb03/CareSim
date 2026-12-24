'use client';
import { type MouseEvent, useEffect, useState } from 'react';
import { type Control, useControl } from './controls.tsx';
import { Link } from './link.tsx';
import { useReducedMotion } from './motion.ts';
import { TIME } from './tokens.ts';

export interface DoorProps {
  control: Control;
  /** The situation in plain words, never a code or the name of a skill. */
  title: string;
  /** "Guided. Due Friday." For a shut door: why it is shut. */
  note: string;
  /** What the button says, such as "Go in" or "Continue". Left out when the door is shut. */
  goIn?: string;
  href?: string;
  /** Called when the door stands open and the light has filled the screen. */
  onIn?: () => void;
}

/** A visit waiting for a trainee. Open: you can go in. Shut: not yet, and the words say why. */
export function Door(props: DoorProps) {
  const { title, note, goIn, href } = props;
  if (goIn && href) return <OpenDoor {...props} goIn={goIn} href={href} />;
  return (
    <div className="door door--shut">
      <span className="clay door-shut" />
      <span className="what">
        <h3 className="heading">{title}</h3>
        <p className="body soft">{note}</p>
      </span>
    </div>
  );
}

/** The door of the house, above the form for signing in. Once it was right, it opens and the light fills the page. */
export function EntryDoor({ opening }: { opening: boolean }) {
  return (
    <>
      <span className={opening ? 'clay entry-door is-opening' : 'clay entry-door'} />
      {opening && <span className="door-light" aria-hidden="true" />}
    </>
  );
}

function OpenDoor({ control, title, note, goIn, href, onIn }: DoorProps & { goIn: string; href: string }) {
  const still = useReducedMotion();
  const [opening, setOpening] = useState(false);
  const registered = useControl(control, { label: `${goIn}. ${title}`, kind: 'link' });
  useEffect(() => {
    if (!opening) return;
    const timer = setTimeout(() => onIn?.(), TIME.mood);
    return () => clearTimeout(timer);
  }, [opening, onIn]);

  const enter = (e: MouseEvent) => {
    // A new tab, or nobody to call: an ordinary link.
    if (!onIn || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    if (still) onIn();
    else setOpening(true);
  };
  return (
    <Link {...registered} className={opening ? 'door is-opening' : 'door'} href={href} onClick={enter}>
      <span className="clay swing" />
      <span className="what">
        <h3 className="heading">{title}</h3>
        <p className="body">{note}</p>
        <span className="btn">{goIn}</span>
      </span>
      {opening && <span className="door-light" aria-hidden="true" />}
    </Link>
  );
}
