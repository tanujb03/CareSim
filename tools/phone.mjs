// pnpm phone: opens the app of "pnpm dev" to a phone on the same Wi-Fi, until Ctrl+C. For trying it out, never for others.
//
// Phones keep a sign-in only from an address with https, so this stands in front of the app with a certificate of its
// own. Nobody vouches for it, so the phone warns once. The key is made anew each time and never saved.
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { request } from 'node:http';
import { createServer } from 'node:https';
import { connect } from 'node:net';
import { networkInterfaces } from 'node:os';

const APP = { host: 'localhost', port: 3200 };
const HOME = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;

// The few parts of DER that a certificate needs: each is its kind, its length and what is in it.
const der = (kind, ...parts) => {
  const inside = Buffer.concat(parts.map((one) => Buffer.from(one)));
  const n = inside.length;
  const length = n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255];
  return Buffer.concat([Buffer.from([kind, ...length]), inside]);
};
const list = (...parts) => der(0x30, ...parts);
const id = (hex) => der(0x06, Buffer.from(hex, 'hex'));
const day = (at) => der(0x18, `${at.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z`);
const DAY = 86_400_000;
const [COMMON_NAME, OTHER_NAMES, FOR_SERVERS] = ['550403', '551d11', '551d25'];

/** A certificate for these addresses, good for two days. */
export function certificateFor(addresses, now = new Date()) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const signed = list(id('2a8648ce3d040302')); // ECDSA with SHA-256
  const name = list(der(0x31, list(id(COMMON_NAME), der(0x0c, 'CareSim on this computer'))));
  const names = list(...addresses.map((one) => der(0x87, one.split('.').map(Number))));
  const body = list(
    der(0xa0, der(0x02, [2])), // Version 3
    der(0x02, [1], randomBytes(8)),
    signed,
    name,
    list(day(new Date(now.getTime() - DAY)), day(new Date(now.getTime() + DAY))),
    name,
    publicKey.export({ type: 'spki', format: 'der' }),
    der(
      0xa3,
      list(list(id(OTHER_NAMES), der(0x04, names)), list(id(FOR_SERVERS), der(0x04, list(id('2b06010505070301'))))),
    ),
  );
  const whole = list(body, signed, der(0x03, [0], sign('sha256', body, privateKey)));
  const cert = `-----BEGIN CERTIFICATE-----\n${whole.toString('base64').replace(/.{64}/g, '$&\n')}\n-----END CERTIFICATE-----\n`;
  return { cert, key: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
}

/** Only these addresses are its own. Another name could be made to lead here by somebody else. */
const isOwn = ({ headers }, addresses) => addresses.includes((headers.host ?? '').replace(/:\d+$/, ''));

/** What the app is told: a call from this page is one from its own address. A call from any other page stays what it is. */
export function headersFor({ headers }, app = APP) {
  const own = `https://${headers.host}`;
  const address = `${app.host}:${app.port}`;
  return { ...headers, host: address, ...(headers.origin === own ? { origin: `http://${address}` } : {}) };
}

/** The server that stands in front of the app. */
export function createDoor(addresses, app = APP) {
  const door = createServer(certificateFor(addresses), (asked, answer) => {
    if (!isOwn(asked, addresses)) return answer.writeHead(421).end();
    const { method, url: path } = asked;
    const passed = request({ ...app, method, path, headers: headersFor(asked, app) }, (res) => {
      answer.writeHead(res.statusCode ?? 502, res.headers);
      res.pipe(answer);
    });
    passed.on('error', () => {
      if (!answer.headersSent) answer.writeHead(502, { 'content-type': 'text/plain' });
      answer.end('CareSim does not answer. Is "pnpm dev" running?');
    });
    // Whoever leaves in the middle of an answer ends it for the app too.
    answer.on('close', () => passed.destroy());
    asked.pipe(passed);
  });
  // The line over which Next.js tells a page in development what has changed.
  door.on('upgrade', (asked, phone, first) => {
    if (!isOwn(asked, addresses)) return phone.destroy();
    const own = connect(app.port, app.host, () => {
      const headers = Object.entries(headersFor(asked, app)).map(([name, value]) => `${name}: ${value}\r\n`);
      own.write(`GET ${asked.url} HTTP/1.1\r\n${headers.join('')}\r\n`);
      own.write(first);
      own.pipe(phone).pipe(own);
    });
    own.on('error', () => phone.destroy());
    phone.on('error', () => own.destroy());
  });
  return door;
}

if (import.meta.main) {
  const PORT = 3443;
  const found = Object.entries(networkInterfaces()).flatMap(([name, all = []]) =>
    all.filter((one) => one.family === 'IPv4' && HOME.test(one.address)).map((one) => ({ name, address: one.address })),
  );
  if (found.length === 0) {
    console.error('This computer is in no Wi-Fi or home network, so no phone can reach it.');
    process.exit(1);
  }
  const app = await fetch(`http://${APP.host}:${APP.port}/health`).catch(() => undefined);
  if (!app?.ok) {
    console.error('CareSim does not answer. Start "pnpm dev" in another window first, and wait for "Ready".');
    process.exit(1);
  }
  const door = createDoor(found.map(({ address }) => address));
  door.on('error', (error) => {
    console.error(
      error.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Is "pnpm phone" already open?` : error.message,
    );
    process.exit(1);
  });
  door.listen(PORT, '0.0.0.0', () => {
    const lines = found.map(({ name, address }) => `  https://${address}:${PORT}   (${name})`);
    console.log(
      [
        'On the phone, in the same Wi-Fi, open this address, with "https":',
        ...lines,
        'The phone warns that the connection is not private, because this computer vouches for itself. Go on anyway.',
        'Everybody in this Wi-Fi can open it, and the passwords of the demo are public. Ctrl+C closes it.',
      ].join('\n'),
    );
  });
}
