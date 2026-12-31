import type { Rule, ScenarioContent } from '@caresim/contracts';
import { COUNTERPARTS, LIBRARY } from '../library.ts';
import { isSameState, type State, startState } from '../state.ts';
import { playEvent } from '../turn.ts';

// Only for tests. The checker once more, as simply as possible: it leaves nothing out, plays everything with the engine
// itself, and answers each question of the table in the design by looking through all it has seen. Far too slow for
// a real scenario. It shares nothing with the real checker but the engine and the library of events.

/** A situation with everything in it, and the shortest list of events that leads to it. */
type Node = { state: State; way: string[] };
/** One event in one situation. Without `to`, the "auto" rules did not settle. */
type Edge = {
  from: Node;
  event: string;
  fact?: string | undefined;
  to: Node | undefined;
  rounds: string[][];
  ran: string[];
};
export type SlowFinding = [code: string, place: string, path?: string[]];

const TICK = 'tick';
const KNOWN_WITHOUT_WALKING = ['08', '10', '11', '15', '18', '19', '20', '22', '23'].map((number) => `CHK-${number}`);
const ENGLISH = 'en';

export function checkSlowly(content: ScenarioContent, approved: readonly string[], most: number) {
  const { rules, stages, endings, facts, events, meta } = content;
  const hidden = facts.filter((fact) => fact.visibility === 'hidden').map((fact) => fact.id);
  // Naming a hidden fact is something else for each of them.
  const steps = [...new Set([...events.map((event) => event.id), 'quiet'])]
    .filter((event) => event !== 'auto')
    .flatMap((event): { event: string; fact?: string }[] =>
      event === 'named_hidden_fact' ? hidden.map((fact) => ({ event, fact })) : [{ event }],
    );
  const moves = [...new Set(steps.map((step) => step.event))];
  const found: SlowFinding[] = [];
  const add = (code: string, place: string, path: string[] = []) =>
    found.push(path.length > 0 ? [code, place, path] : [code, place]);

  // CHK-20
  const lost = new Set<string>();
  const there: { [part: string]: string[] } = {
    stages: stages.map((one) => one.id),
    endings: endings.map((one) => one.id),
    facts: facts.map((one) => one.id),
    hidden,
    vars: content.vars.map((one) => one.id),
    events: events.map((one) => one.id),
    characters: content.characters.map((one) => one.id),
    hints: content.hints.map((one) => one.id),
    rules: rules.map((one) => one.id),
  };
  for (const [part, ids] of Object.entries(there)) {
    for (const id of ids)
      if (ids.filter((other) => other === id).length > 1 && part !== 'hidden') lost.add(`${part}.${id}`);
  }
  const named = { stage: 'stages', var: 'vars', has: 'facts', lacks: 'facts', names: 'hidden' };
  const changed = { add: 'vars', set: 'vars', unlock: 'facts', goTo: 'stages', end: 'endings' };
  for (const { id, when = [], do: effects } of rules) {
    for (const [table, parts] of [[named, when] as const, [changed, effects] as const]) {
      for (const [word, part] of Object.entries(table)) {
        for (const name of parts.flatMap((one) =>
          Object.entries(one).flatMap(([key, value]) => (key === word ? [value] : [])),
        )) {
          if (!there[part]?.includes(String(name)))
            lost.add(`rules.${id}, ${part === 'hidden' ? 'facts' : part}.${name}`);
        }
      }
    }
  }
  for (const { id, answeredBy = '' } of rules)
    if (answeredBy !== '' && !there.characters?.includes(answeredBy)) lost.add(`rules.${id}, characters.${answeredBy}`);
  for (const place of lost) add('CHK-20', place);
  const isLost = lost.size > 0;

  // "auto" rules as rules of an event of their own, so that the engine can play their rounds one by one.
  const byRound = { ...content, rules: rules.map((rule) => (rule.on === 'auto' ? { ...rule, on: TICK } : rule)) };
  const play = (from: Node, event: string, fact?: string): Omit<Edge, 'to'> & { state: State | undefined } => {
    const once = (state: State, on: string) => {
      const result = playEvent(byRound, state, on, fact);
      if (!result.ok) throw new Error('There are no "auto" rules here');
      return { state: result.state, rules: result.ran.map((run) => run.rule) };
    };
    const truth = playEvent(content, from.state, event, fact);
    const first = once(from.state, event);
    const rounds = [first.rules];
    const ran = [...first.rules];
    let state = first.state;
    for (let round = 1; round <= 8 && state.ending === undefined; round++) {
      const after = once(state, TICK);
      rounds.push(after.rules);
      if (isSameState(after.state, state)) break;
      ran.push(...after.rules);
      state = after.state;
    }
    if (truth.ok && !isSameState(truth.state, state)) throw new Error('Round by round must be the same as at once');
    return { from, event, fact, rounds, ran, state: truth.ok ? truth.state : undefined };
  };

  const nodes = new Map<string, Node>();
  const nodeOf = (state: State, way: string[]): Node => {
    const sorted = [state.facts, state.fired, state.flags].map((list) => list.toSorted());
    const key = JSON.stringify([state.stage, state.vars, sorted, state.ending]);
    const node = nodes.get(key) ?? { state, way };
    nodes.set(key, node);
    return node;
  };
  const start = nodeOf(startState(content), []);
  const edges: Edge[] = [];
  for (const from of isLost ? [] : nodes.values()) {
    if (nodes.size > most) return undefined;
    if (from.state.ending !== undefined) continue;
    for (const { event, fact } of steps) {
      // He must not have told it yet: a fact is named "before he has said so".
      if (fact !== undefined && from.state.facts.includes(fact)) continue;
      const { state, ...edge } = play(from, event, fact);
      edges.push({ ...edge, to: state && nodeOf(state, [...from.way, event]) });
    }
  }

  const all = isLost ? [] : [...nodes.values()];
  // Where the first event finds him, once "auto" rules have done what they had to do at the start.
  const settled = isLost ? start.state : (play(start, 'nothing at all').state ?? start.state);
  const before = (from: Node) => (from === start ? settled : from.state);
  const wayOf = (edge: Edge) => [...edge.from.way, edge.event];
  const kindOf = (node: Node) => endings.find((ending) => ending.id === node.state.ending)?.kind;
  const groupOf = (id: string) => {
    const event = events.find((one) => one.id === id);
    const known = Object.entries(LIBRARY).find(([, ids]) => (ids as readonly string[]).includes(id))?.[0];
    return known ?? event?.group;
  };
  const isKind = (event: string) => ['good', 'body'].includes(groupOf(event) ?? '');

  // CHK-01
  for (const { id } of stages) if (!all.some((node) => node.state.stage === id)) add('CHK-01', `stages.${id}`);

  // CHK-02
  const open = new Set(all.filter((node) => node.state.ending !== undefined));
  for (let before = -1; before !== open.size; ) {
    before = open.size;
    for (const { from, to } of edges) if (to && open.has(to)) open.add(from);
  }
  if (!open.has(start)) add('CHK-02', `stages.${start.state.stage}`);
  for (const { id } of stages) {
    const lost = edges.find(({ from, to }) => open.has(from) && to && !open.has(to) && to.state.stage === id);
    if (lost) add('CHK-02', `stages.${id}`, wayOf(lost));
  }

  // CHK-03
  for (const id of hidden) if (!all.some((node) => node.state.facts.includes(id))) add('CHK-03', `facts.${id}`);

  // CHK-04
  const gives = (rule: Rule) =>
    rule.do.flatMap((one) => ('set' in one ? [`number ${one.set}`] : 'goTo' in one ? ['stage'] : []));
  const isClash = (a: Rule, b: Rule) =>
    (a.priority ?? 0) === (b.priority ?? 0) && gives(a).some((name) => gives(b).includes(name));
  rules.forEach((a, i) => {
    for (const b of rules.slice(i + 1)) {
      const edge = edges.find(({ rounds }) => rounds.some((round) => round.includes(a.id) && round.includes(b.id)));
      const [one, other] = [a.id, b.id].sort();
      if (edge && isClash(a, b)) add('CHK-04', `rules.${one}, rules.${other}`, wayOf(edge));
    }
  });

  // CHK-05
  const inCircles = new Set<string>();
  for (const edge of edges) {
    const last = edge.rounds.at(-1) ?? [];
    if (edge.to) continue;
    if (last.some((id) => !inCircles.has(id))) add('CHK-05', last.map((id) => `rules.${id}`).join(', '), wayOf(edge));
    for (const id of edge.rounds.flat()) inCircles.add(id);
  }

  // CHK-06 and CHK-13: only good and body events.
  const kindly = new Map<Node, string[]>([[start, []]]);
  for (const [node, way] of kindly) {
    for (const { from, event, to } of edges) {
      if (from === node && to && isKind(event) && !kindly.has(to)) kindly.set(to, [...way, event]);
    }
  }
  if (![...kindly.keys()].some((node) => kindOf(node) === 'good')) add('CHK-06', 'endings');
  for (const { id } of endings) {
    const way = [...kindly].find(([node]) => node.state.ending === id)?.[1] ?? [];
    if (way.length > 20) add('CHK-13', `endings.${id}`, way);
  }

  // CHK-07
  for (const { id, kind } of endings) {
    const node = all.find(({ state }) => state.ending === id && state.flags.includes('criticalUnsafe'));
    if (kind === 'good' && node) add('CHK-07', `endings.${id}`, node.way);
  }

  // CHK-08
  for (const { id } of content.criteria) {
    const shownBy = content.rubric.filter((row) => row.criterionId === id).flatMap((row) => row.shownBy);
    if (!shownBy.some((event) => moves.includes(event))) add('CHK-08', `criteria.${id}`);
  }

  // CHK-09
  const help = edges.filter((edge) => edge.event === 'called_for_help');
  const isMove = ({ from, to }: Edge) =>
    to !== undefined && (to.state.stage !== before(from).stage || to.state.ending !== before(from).ending);
  const withoutHelp = new Set([start]);
  for (const node of withoutHelp) {
    for (const { from, event, to } of edges)
      if (from === node && to && event !== 'called_for_help') withoutHelp.add(to);
  }
  const needsHelp = endings.some(
    ({ id }) =>
      all.some((node) => node.state.ending === id) && ![...withoutHelp].some((node) => node.state.ending === id),
  );
  if (meta.safetyCritical && !help.some(isMove) && !needsHelp) add('CHK-09', 'events.called_for_help');

  // CHK-10 and CHK-15
  for (const language of new Set([ENGLISH, ...approved])) {
    for (const { id } of stages) {
      const lines = content.text[language]?.stages?.[id]?.fallback ?? [];
      if (lines.length === 0) add('CHK-10', `text.${language}.stages.${id}.fallback`);
    }
  }
  for (const language of Object.keys(content.text)) {
    if (!approved.includes(language)) add('CHK-15', `text.${language}`);
  }

  // CHK-11. The whole state is known here, so it is enough to look whether the fact is in it.
  const leaks = new Map<string, string[]>();
  const words = content.text.en ?? {};
  const say = (
    place: string,
    text: string | undefined,
    way: (locked: (node: Node) => boolean) => string[] | undefined,
  ) => {
    for (const { id, guardTerms } of facts.filter((fact) => fact.visibility === 'hidden')) {
      const said = (text ?? '').toLowerCase().split(/[^a-z]+/);
      if (place === `facts.${id}.fact` || !guardTerms.en?.some((term) => said.includes(term))) continue;
      const found = way((node) => !node.state.facts.includes(id));
      const known = leaks.get(place);
      if (found && (!known || found.length < known.length)) leaks.set(place, found);
    }
  };
  const always = () => [];
  const inNode = (is: (node: Node) => boolean) => (locked: (node: Node) => boolean) =>
    all.find((node) => is(node) && locked(node))?.way;
  const inEdge = (is: (edge: Edge) => boolean) => (locked: (node: Node) => boolean) => {
    const edge = edges.find((one) => is(one) && one.to && locked(one.to));
    return edge && wayOf(edge);
  };
  say('title', words.title, always);
  say('briefing', words.briefing, always);
  for (const { id, visibility } of facts) {
    say(`facts.${id}.tell`, words.facts?.[id]?.tell, always);
    say(
      `facts.${id}.fact`,
      words.facts?.[id]?.fact,
      visibility === 'known' ? always : inNode((node) => node.state.facts.includes(id)),
    );
    say(
      `facts.${id}.said`,
      words.facts?.[id]?.said,
      inNode((node) => node.state.facts.includes(id)),
    );
  }
  for (const { id } of stages) {
    const inStage = inNode((node) => node.state.stage === id);
    say(`stages.${id}.direction`, words.stages?.[id]?.direction, inStage);
    for (const line of words.stages?.[id]?.fallback ?? []) say(`stages.${id}.fallback`, line, inStage);
  }
  for (const { id } of events) say(`events.${id}.name`, words.events?.[id]?.name, always);
  // The words may be written down under the event, or under the name of the feeling.
  for (const [id, text] of Object.entries(words.perception ?? {})) {
    const when = content.perception
      .filter(({ event, feels }) => event === id || feels === id)
      .map(({ event }) => event);
    say(
      `perception.${id}`,
      text,
      inEdge((edge) => when.includes(edge.event)),
    );
  }
  for (const { id, stage } of content.hints) {
    say(`hints.${id}`, words.hints?.[id], stage === undefined ? always : inNode((node) => node.state.stage === stage));
  }
  for (const { id } of rules)
    say(
      `because.${id}`,
      words.because?.[id],
      inEdge((edge) => edge.ran.includes(id)),
    );
  for (const { id } of endings)
    say(
      `endings.${id}.line`,
      words.endings?.[id]?.line,
      inNode((node) => node.state.ending === id),
    );
  for (const [place, way] of leaks) add('CHK-11', `text.en.${place}`, way);

  // CHK-11 for IDs: each part between "_" is a word. The random scenarios have guard terms of one word only.
  const leakingIds = new Map<string, string[]>();
  const names: [place: string, name: string, way: (locked: (node: Node) => boolean) => string[] | undefined][] = [
    ['meta.setting', meta.setting ?? '', always],
    ...meta.topics.map((topic): (typeof names)[number] => [`meta.topics.${topic}`, topic, always]),
    ...content.characters.flatMap(({ id, figure = '', speechStyle = '', voice = '' }): typeof names => [
      [`characters.${id}.figure`, figure, always],
      [`characters.${id}.speechStyle`, speechStyle, always],
      [`characters.${id}.voice`, voice, always],
    ]),
    ...content.hints.map(({ id, stage }): (typeof names)[number] => [
      `hints.${id}`,
      id,
      stage === undefined ? always : inNode((node) => node.state.stage === stage),
    ]),
    ...content.vars
      .filter(({ id }) => id !== 'trust')
      .map(({ id }): (typeof names)[number] => [`vars.${id}`, id, always]),
    ...rules
      .filter(({ once }) => once)
      .map(({ id }): (typeof names)[number] => [`rules.${id}`, id, inNode((node) => node.state.fired.includes(id))]),
    ...endings.map(({ id }): (typeof names)[number] => [
      `endings.${id}`,
      id,
      inNode((node) => node.state.ending === id),
    ]),
    ...events.map(({ id }): (typeof names)[number] => [`events.${id}`, id, always]),
    ...stages.flatMap(({ id, cue = '', nudge }): typeof names => {
      const inStage = inNode((node) => node.state.stage === id);
      return [
        [`stages.${id}`, id, inStage],
        [`stages.${id}.cue`, cue, inStage],
        [`stages.${id}.nudge.cue`, nudge?.cue ?? '', inStage],
      ];
    }),
    ...content.perception.map(({ event, feels }): (typeof names)[number] => [
      `perception.${event}.feels`,
      feels,
      inEdge((edge) => edge.event === event),
    ]),
  ];
  for (const [place, name, way] of names) {
    const isFree = place.startsWith('events.') || place.startsWith('perception.');
    if (isFree && (Object.values(LIBRARY).flat() as string[]).includes(name)) continue;
    for (const { id, guardTerms } of facts.filter((fact) => fact.visibility === 'hidden')) {
      const terms = Object.values(guardTerms).flat();
      if (!name.split('_').some((part) => terms.includes(part))) continue;
      const found = way((node) => !node.state.facts.includes(id));
      const known = leakingIds.get(place);
      if (found && (!known || found.length < known.length)) leakingIds.set(place, found);
    }
  }
  for (const [place, way] of leakingIds) add('CHK-11', place, way);

  // CHK-12
  const tried = new Set(edges.flatMap((edge) => edge.rounds.flat()));
  for (const { id } of rules) if (!tried.has(id)) add('CHK-12', `rules.${id}`);

  // CHK-14
  for (const event of moves.filter((one) => groupOf(one) === 'poor')) {
    const raises = ({ from, to }: Edge) => (to?.state.vars.trust ?? 0) > (before(from).vars.trust ?? 0);
    const edge = edges.find((one) => one.event === event && one.to && raises(one));
    if (edge) add('CHK-14', `events.${event}`, wayOf(edge));
  }

  // CHK-16: every way, as long as it has fewer than 2 good or body events. Two passes: with none, and with one.
  const cheap = new Map<string, { node: Node; good: number; way: string[] }>();
  const cost = (node: Node, good: number) => `${all.indexOf(node)} ${good}`;
  cheap.set(cost(start, 0), { node: start, good: 0, way: [] });
  for (const { node, good, way } of cheap.values()) {
    for (const { from, event, to } of edges) {
      const after = good + (isKind(event) ? 1 : 0);
      if (from !== node || !to || after >= 2 || cheap.has(cost(to, after))) continue;
      cheap.set(cost(to, after), { node: to, good: after, way: [...way, event] });
    }
  }
  for (const { id, kind } of endings) {
    const first = [...cheap.values()].find(({ node }) => node.state.ending === id);
    if (kind === 'good' && first) add('CHK-16', `endings.${id}`, first.way);
  }

  // CHK-17. The same fact again and again, not one after the other.
  const wins = new Set<string>();
  for (const { event, fact } of steps) {
    let node: Node | undefined = start;
    for (let times = 1; times <= 30 && node && node.state.ending === undefined; times++) {
      const last: Node = node;
      if (wins.has(event) || (fact !== undefined && last.state.facts.includes(fact))) break;
      node = edges.find((edge) => edge.from === last && edge.event === event && edge.fact === fact)?.to;
      if (!node) break;
      const trust = node.state.vars.trust ?? 0;
      const isTrusted = trust >= 8 && trust > (before(last).vars.trust ?? 0);
      if (!isTrusted && !(kindOf(node) === 'good' && times > 1)) continue;
      wins.add(event);
      add('CHK-17', `events.${event}`, Array(times).fill(event));
      break;
    }
  }

  // CHK-18
  if (endings.filter((ending) => ending.main).length !== 1) add('CHK-18', 'endings');

  // CHK-19
  const library: string[] = Object.values(LIBRARY).flat();
  for (const { id, group, own, better = [] } of events) {
    const isKnown = better.some((one) => one !== id && (moves.includes(one) || library.includes(one)));
    if (own && !library.includes(id) && ['poor', 'unsafe'].includes(groupOf(id) ?? group) && !isKnown)
      add('CHK-19', `events.${id}`);
  }

  // CHK-23. The table of the design, and for the author's own events what the author named.
  const table: { [event: string]: readonly string[] } = COUNTERPARTS;
  const isPartial = endings.some((ending) => ending.kind === 'partial');
  for (const event of moves) {
    const isOwn = !library.includes(event);
    const own = events.find((one) => one.id === event);
    const isOwnMistake = own?.own && ['poor', 'unsafe'].includes(own.group);
    const named = isOwn ? (isOwnMistake ? (own.better ?? []) : []) : (table[event] ?? []);
    const leaving = event === 'offered_to_return_later' && isPartial ? ['acknowledged_feeling'] : [];
    if ([...named, ...leaving].some((one) => isKind(one) && !moves.includes(one))) add('CHK-23', `events.${event}`);
  }

  // CHK-21
  for (const { id } of endings) if (!all.some((node) => node.state.ending === id)) add('CHK-21', `endings.${id}`);

  // CHK-22. The random scenarios have terms in Latin letters only.
  for (const { id, guardTerms, visibility } of facts) {
    for (const language of new Set([ENGLISH, ...approved])) {
      const guards = (guardTerms[language] ?? []).some((term) => /[a-z0-9]/i.test(term));
      if (visibility === 'hidden' && !guards) add('CHK-22', `facts.${id}.guardTerms.${language}`);
    }
  }

  // Without a walk, nothing can be said about what only a walk shows.
  const isKnown = ([code]: SlowFinding) => !isLost || KNOWN_WITHOUT_WALKING.includes(code);
  return { found: found.filter(isKnown), states: all.map((node) => node.state) };
}
