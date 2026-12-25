import { createServer } from 'node:http';
import { afterEach, expect, test } from 'vitest';
import { deployApi } from './deploy-api.mjs';

// A stand-in for Render and for the API. The real ones are tried in part B of the chapter, with an account.
const servers = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});
async function standIn({ statuses = ['live'], ready = [200], start = 201 }) {
  const seen = [];
  const next = (list) => (list.length > 1 ? list.shift() : list[0]);
  const server = createServer(async (req, res) => {
    let sent = '';
    for await (const part of req) sent += part;
    seen.push(`${req.method} ${req.url}${sent && ` ${sent}`}`);
    if (req.url === '/ready') return res.writeHead(next(ready)).end('{}');
    if (req.headers.authorization !== 'Bearer the-key') return res.writeHead(401).end();
    if (req.method === 'POST') return res.writeHead(start).end(start === 201 ? '{"id":"dep-1"}' : '');
    const status = next(statuses);
    if (status === 'lost') return req.socket.destroy();
    res.writeHead(200).end(JSON.stringify({ id: 'dep-1', status }));
  });
  servers.push(server);
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const said = [];
  const run = (key = 'the-key') =>
    deployApi(
      { key, service: 'srv-1', origin, commit: '0123456789abcdef' },
      { render: origin, pause: 5, minutes: 0.02, say: (line) => said.push(line) },
    );
  return { seen, said, run };
}

test('starts exactly this commit, waits until it is live, and then until it reaches its database', async () => {
  const statuses = ['build_in_progress', 'build_in_progress', 'lost', 'update_in_progress', 'live'];
  const { seen, said, run } = await standIn({ statuses, ready: [503, 200] });
  await run();
  expect(seen[0]).toBe('POST /services/srv-1/deploys {"commitId":"0123456789abcdef"}');
  expect(seen.filter((one) => one === 'GET /ready')).toHaveLength(2);
  expect(said.slice(1)).toEqual(['build_in_progress', 'update_in_progress', 'live', 'The new API is ready.']);
});

test.each(['build_failed', 'update_failed', 'canceled'])('a deployment that ends as %s fails', async (status) => {
  const { seen, run } = await standIn({ statuses: ['build_in_progress', status] });
  await expect(run()).rejects.toThrow(`The new API does not run: ${status}. The one before it still does.`);
  expect(seen).not.toContain('GET /ready');
});

test('gives up when it takes too long, has no database, or may not start', async () => {
  await expect((await standIn({ statuses: ['queued'] })).run()).rejects.toThrow('was not live after');
  await expect((await standIn({ ready: [503] })).run()).rejects.toThrow('does it reach its database?');
  await expect((await standIn({})).run('wrong')).rejects.toThrow('It answered 401');
  await expect((await standIn({ start: 202 })).run()).rejects.toThrow('may still go live');
});
