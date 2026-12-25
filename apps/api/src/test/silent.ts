import { type AddressInfo, connect, createServer, type Socket } from 'node:net';
import { inject } from 'vitest';

/**
 * The test database behind a door that can be shut. A shut door takes every call and never answers, as a frozen
 * computer does. Opened again, those who called meanwhile are either heard after all, or never.
 */
export async function silentDatabase() {
  const port = Number(/:(\d+)/.exec(inject('mongoUri').replace('mongodb://', ''))?.[1]);
  type Pair = readonly [caller: Socket, database: Socket];
  const pairs = new Set<Pair>();
  const joined = new Set<Pair>();
  let shut = false;
  const server = createServer((caller) => {
    const database = connect(port, '127.0.0.1');
    const pair = [caller, database] as const;
    pairs.add(pair);
    for (const one of pair)
      one
        .on('error', () => undefined)
        .on('close', () => {
          for (const each of pair) each.destroy();
          pairs.delete(pair);
          joined.delete(pair);
        });
    if (!shut) join(pair);
  });
  const join = (pair: Pair) => {
    if (joined.has(pair)) return; // Joined twice, everything would be said twice.
    joined.add(pair);
    const [caller, database] = pair;
    caller.pipe(database);
    database.pipe(caller);
  };
  const part = (pair: Pair) => {
    joined.delete(pair);
    const [caller, database] = pair;
    caller.unpipe().pause();
    database.unpipe().pause();
  };
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    // "Direct", or the driver would learn the real address and go round this door.
    uri: `mongodb://127.0.0.1:${(server.address() as AddressInfo).port}/?directConnection=true`,
    shut() {
      shut = true;
      pairs.forEach(part);
    },
    open({ hearing }: { hearing: boolean }) {
      shut = false;
      if (hearing) pairs.forEach(join);
    },
    async close() {
      for (const pair of pairs) for (const one of pair) one.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
