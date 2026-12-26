import { createPrivateWords } from '@caresim/copilot';

/** Names from the answers of the API, which no AI service may get (SDD 18). Only in memory, until somebody signs out. */
export const privateWords = createPrivateWords();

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
