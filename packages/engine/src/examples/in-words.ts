import type { Moment, PathNotTaken } from '../path.ts';
import type { ProfileName } from '../profiles.ts';
import type { Swarm } from '../swarm.ts';

// Only for tests. Says a result in plain sentences, to show that its numbers are enough to explain it. The words on
// real screens are in packages/lang; the sentences for the path are those of the design, section 12.4.

const DID: { readonly [event: string]: string } = {
  commanded: 'You gave an order.',
  offered_to_return_later: 'You left.',
  used_force: 'You used force.',
};
const HAD: { readonly [event: string]: string } = {
  asked_permission: 'you had asked permission',
  acknowledged_feeling: 'you had acknowledged the feeling',
  gave_space: 'you had given space',
};
const WHO: { readonly [name in ProfileName]: string } = {
  skilled: 'skilled',
  rushed: 'rushed',
  rude: 'rude',
  oversteps_role: 'doing more than their role',
};

function change(from: number, to: number): string {
  if (from === to) return `stayed at ${to}`;
  return `${to < from ? 'fell' : 'rose'} from ${from} to ${to}`;
}

function wouldHave(before: number, could: number): string {
  if (could === before) return `it would have stayed at ${could}`;
  return `it would have ${could > before ? 'risen' : 'fallen'} to ${could}`;
}

function away({ steps: { after, could } }: Moment): string {
  if (could === undefined) return 'The main ending could not be reached either way.';
  const then = `The main ending was then ${could} good ${could === 1 ? 'step' : 'steps'} away`;
  return after === undefined
    ? `${then}. After what you did, it could not be reached any more.`
    : `${then}, not ${after}.`;
}

export function pathInWords(path: PathNotTaken): string[] {
  if (path.found === 'not_known') return [`We cannot tell: ${path.why}.`];
  const { turns, mistakes } = path.looked;
  const looked = `Turns looked at: ${turns}. Events with a better one: ${mistakes}.`;
  if (path.found === 'nothing_better') return ['We looked at every turn. There was no better path.', looked];
  return [
    ...path.moments.map((moment) => {
      const { turn, did, better, trust } = moment;
      const happened = `Turn ${turn}. ${DID[did] ?? did} Trust ${change(trust.before, trust.after)}.`;
      return `${happened} If ${HAD[better] ?? better}, ${wouldHave(trust.before, trust.could)}. ${away(moment)}`;
    }),
    looked,
  ];
}

const percent = (share: number) => `${Math.round(share * 100)}%`;
const number = (value: number) => String(Math.round(value * 10) / 10);

export function swarmInWords({ trainees, endings, unfinished, length, stuckIn, leftOut }: Swarm): string[] {
  const kinds = Object.entries(WHO) as [ProfileName, string][];
  return [
    `${trainees.all} made-up trainees. A visit took ${number(length.all)} turns on average.`,
    ...endings.map(({ id, people, share }) => {
      const each = kinds.map(([name, who]) => `${who} ${percent(share[name])}`);
      return `Ending "${id}": ${people.all} people, ${percent(share.all)}. Of each kind: ${each.join(', ')}.`;
    }),
    `Not finished after 30 turns: ${unfinished.all} people.`,
    ...stuckIn.map(
      ({ stage, people, came, most, turns }) =>
        `Many get stuck in "${stage}": ${came} people came there, and ${people} of them spent 10 turns or more. ` +
        `The largest group among those: ${WHO[most]}. On average, that kind spends ${number(turns)} turns there.`,
    ),
    ...kinds
      .filter(([name]) => leftOut[name].length > 0)
      .map(
        ([name, who]) =>
          `This scenario does not listen for what these would also do (${who}): ${leftOut[name].join(', ')}.`,
      ),
  ];
}
