import { type Ai, type Listening, listen, speak } from '@caresim/ai';
import { LANGUAGES, type Language } from '@caresim/lang';
import { type Minds, type Moment, NoCallLeft } from './minds.ts';
import { type Line, whatHeKnows } from './patient.ts';
import { type Fault, faultIn } from './reply-check.ts';
import { lineIn } from './view.ts';

// The two jobs of a turn, done by an AI (SDD 10). Whatever was said on the visit goes through `neutral.hide` before it
// leaves for a service, and so does what an author wrote, who may have named their centre. All of it is marked as a person's words, so that
// it reaches only services that may not train with them (SDD 18).

/** For one call. Two of them fit into the time that the Listener leaves. */
const FOR_ONE_REPLY = 5500;
/** "Regenerate", and after a second failure the stage's prepared line (SDD 10.3). */
const TRIES = 2;
/**
 * Here no AI speaks, though one listens: a prepared line answers, and the feedback has no line of an AI. Both models that
 * were tried in Marathi had wrong words, wrong forms, or never stopped (SDD 10.1). To let one speak, take the language out.
 */
const NO_AI_SPEAKS: readonly string[] = ['mr'];
export const mayAiSpeak = (language: string): boolean => !NO_AI_SPEAKS.includes(language);

export function known(language: string): Language {
  const found = LANGUAGES.find((one) => one === language);
  if (!found) throw new Error(`No AI speaks "${language}" here`);
  return found;
}

const hiddenIn = (neutral: Moment['neutral'], text: string | undefined) =>
  text === undefined ? undefined : neutral.hide(text, 'centre');

/** What the Listener gets for some words at this moment. Names are hidden in them already. */
export const listeningAt = (
  { content, before, lines, neutral }: Moment,
  hidden: string,
  language: string,
): Listening => ({
  text: hidden,
  language: known(language),
  // What the trainee sees at this moment. In English, as everything else that describes the scene to a model.
  // Its author may have written the centre's own name into it.
  scene: neutral.hide(
    lineIn(content, 'en', (words) => words.stages?.[before.stage]?.cue),
    'centre',
  ),
  before: lines.map(({ by, text }) => ({
    who: by ? 'other' : 'trainee',
    text: neutral.hide(text, by ? 'scene' : 'trainee'),
  })),
  events: content.events.map(({ id, group }) => ({
    ...{ id, harmful: group === 'unsafe' },
    means: hiddenIn(neutral, content.text.en?.events?.[id]?.meaning),
  })),
});

/** `note`: hears why a reply was not used. Never the reply itself. */
export function aiMinds(ai: Ai, note: (fault: Fault) => void): Minds {
  return {
    async listen({ text, language, moment }, signal) {
      const now = await moment();
      const { neutral } = now;
      const answer = await listen(ai, listeningAt(now, neutral.hide(text), language), { words: 'of a person', signal });
      if (!answer.ok)
        throw answer.why === 'used_up' ? new NoCallLeft() : new Error(`Nobody could listen: ${answer.why}`);
      return answer.data.events.map((one) => ({ ...one, quote: neutral.show(one.quote) }));
    },

    async reply({ text, language, state, speaker, events, closing, moment }, signal) {
      if (!mayAiSpeak(language)) throw new Error(`No AI speaks in "${language}"`);
      const { content, before, lines, neutral } = await moment();
      const nameOf = (id: string) => content.text.en?.characters?.[id]?.name ?? id;
      const hidden = [...lines, { text }].map((line) => ({
        ...line,
        text: neutral.hide(line.text, 'by' in line && line.by ? 'scene' : 'trainee'),
      }));
      const told = hidden.map(({ text: said, ...line }): Line => {
        const by = 'by' in line ? line.by : undefined;
        if (by === undefined) return { who: 'carer', text: said };
        return by === speaker ? { who: 'you', text: said } : { who: 'other', name: nameOf(by), text: said };
      });
      const moreOfNow = {
        language: known(language),
        speaker,
        seen: events,
        toldBefore: before.facts,
        closing,
      };
      const asWritten = whatHeKnows(content, state, { ...moreOfNow, lines: told });
      const { persona, knows, tells, shows, direction } = asWritten;
      const own = (text: string) => neutral.hide(text, 'centre');
      const facts = (known: typeof knows) => known.map(({ id, fact }) => ({ id, fact: own(fact) }));
      const speaking = {
        ...asWritten,
        ...{ persona: own(persona), knows: facts(knows), tells: facts(tells) },
        ...{ shows: shows.map(own), direction: own(direction) },
      };
      const trainee = told.flatMap((line) => (line.who === 'carer' ? [line.text] : []));

      for (let tried = 1; tried <= TRIES; tried++) {
        const answer = await speak(ai, speaking, { words: 'of a person', signal, timeout: FOR_ONE_REPLY });
        if (!answer.ok) throw new Error(`Nobody could answer: ${answer.why}`);
        const fault = faultIn(answer.data, { content, state, speaking, trainee });
        if (!fault) return neutral.show(answer.data.reply.trim());
        note(fault);
      }
      throw new Error('No reply passed the checks');
    },
  };
}
