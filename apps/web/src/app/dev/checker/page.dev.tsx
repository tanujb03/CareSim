import { CheckerTrial } from './trial.tsx';

/**
 * /dev/checker: the scenario checker in a background worker, before the studio has a screen for it (S2-06). For
 * developers only, like every page called page.dev.tsx. Paste a scenario as JSON and press "Check".
 */
export default function Page() {
  return <CheckerTrial />;
}
