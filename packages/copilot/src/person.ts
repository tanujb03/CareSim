// The person is in charge (SDD 14.4): whatever they do with the mouse, the keys or a finger stops the sparrow at once.

/** A hand that only rests on the mouse moves it less than this. */
const FAR = 8;
const PRESS = ['pointerdown', 'touchstart', 'mousedown', 'pointerup', 'touchend', 'mouseup', 'click'] as const;

/** The buttons of the Copilot itself, such as Pause, do their own work with the same press. */
const isOwn = ({ target }: Event) => target instanceof Element && target.closest('[data-control^="copilot."]') !== null;

/**
 * Calls "onPerson" at the first thing a person does. The key or press that stops the sparrow does only that: somebody who
 * means "stop" must not send a form or confirm something that has just come under their finger (INV-10). Moving,
 * scrolling and shortcuts of the browser work as always. What the hand does itself is not marked as real, and not seen here.
 */
export function watchPerson(onPerson: () => void): () => void {
  let from: { x: number; y: number } | undefined;
  let stopped = false;
  /** The press that stopped it, until the next one. */
  let swallowing = false;
  let swallowedKey: string | undefined;
  let isOver = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    onPerson();
  };
  const onMove = (event: PointerEvent) => {
    if (!event.isTrusted || stopped) return;
    // On the screen, not on the page: a page that moves under a mouse at rest is no movement of the person.
    const at = { x: event.screenX, y: event.screenY };
    // The first move that is seen may be a long one already.
    from ??= { x: at.x - event.movementX, y: at.y - event.movementY };
    if (Math.hypot(at.x - from.x, at.y - from.y) > FAR) stop();
  };
  const onPress = (event: Event) => {
    if (!event.isTrusted) return;
    // A screen reader or voice control may give a click alone.
    if (event.type === 'pointerdown' || !stopped) {
      swallowing = !stopped && !isOwn(event);
      stop();
      if (isOver && !swallowing) leave();
    }
    if (!swallowing) return;
    event.stopImmediatePropagation();
    // A finger may still scroll the page.
    if (event.type === 'mousedown' || event.type === 'click') event.preventDefault();
    if (event.type !== 'click') return;
    swallowing = false;
    if (isOver) leave();
  };
  const onKey = (event: KeyboardEvent) => {
    if (!event.isTrusted) return;
    if (stopped) {
      // Still the same key: held down, it comes again and again.
      if (event.repeat && event.key === swallowedKey) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      return;
    }
    if (!event.ctrlKey && !event.metaKey && !event.altKey && !isOwn(event)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      swallowedKey = event.key;
    }
    stop();
  };
  // Some browsers press a button only when Space comes up again.
  const onKeyUp = (event: KeyboardEvent) => {
    if (!event.isTrusted || event.key !== swallowedKey) return;
    swallowedKey = undefined;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (isOver) leave();
  };
  const onWheel = (event: Event) => void (event.isTrusted && stop());
  // Nobody would see what it does.
  const onHidden = () => void (document.hidden && stop());

  const about = { capture: true };
  window.addEventListener('pointermove', onMove, about);
  for (const type of PRESS) window.addEventListener(type, onPress, about);
  window.addEventListener('keydown', onKey, about);
  window.addEventListener('keyup', onKeyUp, about);
  window.addEventListener('wheel', onWheel, { capture: true, passive: true });
  document.addEventListener('visibilitychange', onHidden);
  const leave = () => {
    window.removeEventListener('pointermove', onMove, about);
    for (const type of PRESS) window.removeEventListener(type, onPress, about);
    window.removeEventListener('keydown', onKey, about);
    window.removeEventListener('keyup', onKeyUp, about);
    window.removeEventListener('wheel', onWheel, about);
    document.removeEventListener('visibilitychange', onHidden);
  };
  // A press or key that has begun to stop it is swallowed to its end, also when nobody is watched any more.
  return () => {
    isOver = true;
    stopped = true;
    if (!swallowing && swallowedKey === undefined) leave();
  };
}
