import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, expect, test } from 'vitest';
import { ask, type Call } from './providers.ts';

const CALL: Call = {
  ...{ provider: 'groq', model: 'big', key: 'key-of-groq', messages: [{ role: 'user', content: 'May I sit down?' }] },
  ...{ shape: { name: 'patient', schema: {} }, maxTokens: 100, temperature: 0 },
};

test('a model that can think thinks briefly, and longer only for a job that says so', async () => {
  const bodies: Record<string, unknown>[] = [];
  const send: typeof fetch = async (_, init) => {
    bodies.push(JSON.parse(String(init?.body)));
    return Response.json({});
  };
  const call = { ...CALL, model: 'openai/gpt-oss-20b' };
  for (const one of [call, { ...call, effort: 'medium' as const }]) await ask(one, AbortSignal.timeout(5000), send);
  expect(bodies.map(({ reasoning_effort }) => reasoning_effort)).toEqual(['low', 'medium']);
});

const servers: ReturnType<typeof createServer>[] = [];
/** A real server, so that the real fetch decides whether to follow. */
async function serve(react: RequestListener): Promise<string> {
  const server = createServer(react);
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
}
afterAll(() => {
  for (const server of servers) server.close();
});

test('a redirect from the service takes the key and the words nowhere else, and counts as a failure', async () => {
  const reached: (string | undefined)[] = [];
  const elsewhere = (path: string): RequestListener => {
    return ({ url, headers }, response) => {
      if (url !== path) return void response.writeHead(307, { location: path }).end();
      reached.push(headers.authorization);
      response.setHeader('content-type', 'application/json').end('{"choices":[{"message":{"content":"{}"}}]}');
    };
  };
  const other = await serve(elsewhere('/'));
  const toAnother = await serve((_, response) => void response.writeHead(307, { location: other }).end());
  const toItself = await serve(elsewhere('/other'));
  for (const address of [toAnother, toItself]) {
    const send: typeof fetch = (_, init) => fetch(address, init);
    expect(await ask(CALL, AbortSignal.timeout(5000), send)).toEqual({ ok: false, why: 'unreachable' });
  }
  expect(reached).toEqual([]);
});
