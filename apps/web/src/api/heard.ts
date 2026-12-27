import { createPrivateWords } from '@caresim/copilot';

/** Names from the answers of the API, which no AI service may get (SDD 18). Only in memory, until somebody signs out. */
export const privateWords = createPrivateWords();

let here: string | undefined;
/**
 * Who is signed in, and in which centre. Nothing: they have left. With each change the Copilot begins anew, so that on a
 * shared phone nothing of the last person comes back.
 */
export function isHere(who: string | undefined): void {
  if (who === here) return;
  const before = here;
  here = who;
  if (who === undefined) privateWords.forget();
  else if (before !== undefined) privateWords.startAnew();
}

let isActing = () => false;
/** Whoever carries out steps for the Copilot says here when it does. */
export function actsWhile(when: () => boolean): void {
  isActing = when;
}
/**
 * "Every call carries X-Acting: copilot" (API 2.4). Set where every call of the app passes, so no page can forget it.
 * The server writes it into the log, and refuses whatever needs a person (INV-10, the second lock).
 */
export const actingHeaders = (): Readonly<Record<string, string>> => (isActing() ? { 'X-Acting': 'copilot' } : {});

let open = 0;
let made = 0;
/** Calls on their way, and all there have been. The Copilot waits until none is left. */
export const calls = () => ({ open, made });
/** Give what comes back when the call has ended. */
export function callBegins(): () => void {
  open += 1;
  made += 1;
  return () => {
    open -= 1;
  };
}
