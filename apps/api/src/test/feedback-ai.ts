import { type Ai, createAi, readAiSettings } from '@caresim/ai';
import { now as clock } from '../clock.ts';

type Sent = {
  model: string;
  messages: { role: string; content: string }[];
  response_format: { json_schema: { name: string } };
};
type Judgement = { result: string; evidence?: { turn: number; quote: string }[] };
export type Says = {
  /** By the number of the goal. One that is missing was "not observed". */
  goals?: Readonly<Record<string, Judgement>>;
  points?: readonly { goal: string; turn: number; quote: string; why: string; instead: string; line: string }[];
  /** For the points of the rules, in their order: p1, p2. */
  lines?: Readonly<Record<string, string>>;
};
export type FeedbackAi = {
  /** Each time that it judges, the next one. The last one stays. */
  judges?: readonly Says[];
  /** When it writes lines anew. */
  rewrites?: Readonly<Record<string, string>>;
  /** Which events the Listener hears in a line. A line that is not here: nothing. */
  hears?: Readonly<Record<string, readonly string[]>>;
  isAway?: boolean;
  /** Calls in a day, and how many are used. */
  limit?: number;
  used?: number;
  wait?: number;
};

/** An AI service that answers from a list, for the feedback after a visit. Everything that it is sent is kept. */
export function feedbackAi(answers: FeedbackAi): {
  readonly ai: Ai;
  readonly sent: readonly Sent[];
  /** May be changed while it works. */
  readonly now: { -readonly [K in keyof FeedbackAi]: FeedbackAi[K] };
  readonly jobs: () => string[];
} {
  const sent: Sent[] = [];
  const now = { ...answers };
  let judged = 0;
  const { settings } = readAiSettings({
    ...{ AI_CHAIN_LISTENER: 'groq:one', AI_CHAIN_DEBRIEF: 'groq:one', AI_KEY_GROQ: 'key' },
    AI_LIMIT_GROQ: String(answers.limit ?? 10_000),
  });
  let used = answers.used ?? 0;
  const send = (async (_address, init) => {
    const body = JSON.parse(String(init?.body)) as Sent & {
      response_format: {
        json_schema: { schema: { properties: Record<string, { properties?: Record<string, unknown> }> } };
      };
    };
    sent.push(body);
    if (now.wait) await new Promise((later) => setTimeout(later, now.wait));
    if (now.isAway) return new Response('', { status: 503 });
    const { name, schema } = body.response_format.json_schema;
    const fields = (of: string) => Object.keys(schema.properties[of]?.properties ?? {});
    const text = body.messages.at(-1)?.content ?? '';
    let content: unknown;
    if (name === 'listener') {
      const said = /<trainee_said>\n(.*)\n<\/trainee_said>/.exec(text)?.[1] ?? '';
      const events = now.hears?.[said] ?? [];
      const harmful = fields('harmful');
      const shown = (is: boolean) => (is ? { quote: said, confidence: 0.95 } : { quote: '', confidence: 0 });
      content = {
        harmful: Object.fromEntries(harmful.map((id) => [id, shown(events.includes(id))])),
        events: events.filter((id) => !harmful.includes(id)).map((event) => ({ event, ...shown(true) })),
        imagined: [],
      };
    } else if ('goals' in schema.properties) {
      const says = now.judges?.[Math.min(judged++, now.judges.length - 1)] ?? {};
      content = {
        goals: Object.fromEntries(
          fields('goals').map((id) => [id, { evidence: [], ...(says.goals?.[id] ?? { result: 'not_observed' }) }]),
        ),
        points: says.points ?? [],
        lines: Object.fromEntries(fields('lines').map((id) => [id, says.lines?.[id] ?? ''])),
      };
    } else content = Object.fromEntries(Object.keys(schema.properties).map((id) => [id, now.rewrites?.[id] ?? '']));
    return Response.json({ choices: [{ message: { content: JSON.stringify(content) } }] });
  }) as typeof fetch;
  const count = { add: async () => ++used, read: async () => used };
  const ai: Ai = createAi({ settings, count, record: () => undefined, send, time: () => clock().getTime() });
  /** What kind of call each was. */
  const jobs = () =>
    sent.map(
      ({
        messages,
        response_format: {
          json_schema: { name },
        },
      }) =>
        name === 'listener'
          ? 'listen'
          : messages[0]?.content.includes('written anew') || messages[0]?.content.includes('You write it anew')
            ? 'rewrite'
            : 'judge',
    );
  return { ai, sent, now, jobs };
}
