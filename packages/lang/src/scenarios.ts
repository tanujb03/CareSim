import type { ScenarioContent } from '@caresim/contracts';
import type { Language } from './languages.ts';
import { loadMessages } from './load.ts';

type Reviewable = {
  /** Only true counts. Unknown is the same as not reviewed. */
  readonly clinicallyReviewed?: boolean | undefined;
  readonly content: Pick<ScenarioContent, 'text'>;
};

/** What stands where a scenario is offered or begins. */
export type ScenarioIntroduction = {
  readonly title: string;
  readonly briefing: string | undefined;
  readonly contentNote: string | undefined;
  /** "Demonstration content, not clinically reviewed". Missing only once a qualified person has reviewed it. */
  readonly label?: string;
};

/**
 * The words that introduce a scenario. They come together with the label, so that nobody can show an unreviewed one and
 * forget it (INV-20). `visitIn`: the language of the visit. `readerIn`: that of the interface, for the label.
 */
export async function introduceScenario(
  { clinicallyReviewed, content }: Reviewable,
  visitIn: string,
  readerIn: Language,
): Promise<ScenarioIntroduction> {
  const { title, briefing, contentNote } = { ...content.text.en, ...content.text[visitIn] };
  const { ui } = await loadMessages(readerIn);
  if (title === undefined) throw new Error('A scenario without a title cannot be shown');
  return { title, briefing, contentNote, ...(clinicallyReviewed === true ? {} : { label: ui.notice.demo }) };
}
