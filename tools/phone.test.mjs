import { X509Certificate } from 'node:crypto';
import { createServer } from 'node:http';
import { request } from 'node:https';
import { expect, test } from 'vitest';
import { certificateFor, createDoor, headersFor } from './phone.mjs';

test('the certificate is for this computer’s addresses, for two days, and signed with its own key', () => {
  const cert = new X509Certificate(certificateFor(['192.168.1.7', '10.0.0.200']).cert);
  expect(cert.checkIP('192.168.1.7')).toBe('192.168.1.7');
  expect(cert.checkIP('10.0.0.200')).toBe('10.0.0.200');
  expect(cert.checkIP('192.168.1.8')).toBeUndefined();
  expect(cert.verify(cert.publicKey)).toBe(true);
  expect(Date.parse(cert.validFrom)).toBeLessThan(Date.now());
  expect(Date.parse(cert.validTo) - Date.now()).toBeLessThan(86_400_001);
});

test('only a call from its own page is passed on as one of the app’s own', () => {
  const host = '192.168.1.7:3443';
  const said = (origin) => headersFor({ headers: { host, origin, cookie: 'a=b' } });
  expect(said(`https://${host}`)).toEqual({ host: 'localhost:3200', origin: 'http://localhost:3200', cookie: 'a=b' });
  expect(said('https://evil.example').origin).toBe('https://evil.example');
  expect(headersFor({ headers: { host } })).toEqual({ host: 'localhost:3200' });
});

test('an answer comes through as it is, with its cookies, and an app that is off is named', async () => {
  const app = createServer((asked, answer) => {
    answer.writeHead(201, { 'set-cookie': ['a=1; Secure', 'b=2'], 'x-origin': asked.headers.origin });
    asked.pipe(answer);
  });
  await new Promise((done) => app.listen(0, done));
  const door = createDoor(['127.0.0.1'], { host: 'localhost', port: app.address().port });
  await new Promise((done) => door.listen(0, '127.0.0.1', done));
  const { port } = door.address();
  const post = (host = `127.0.0.1:${port}`) =>
    new Promise((done, fail) => {
      const headers = { host, origin: `https://${host}` };
      const asked = request(
        { host: '127.0.0.1', port, method: 'POST', path: '/x', headers, rejectUnauthorized: false },
        (res) => {
          let body = '';
          res.setEncoding('utf8').on('data', (more) => {
            body += more;
          });
          res.on('end', () => done({ status: res.statusCode, headers: res.headers, body }));
        },
      );
      asked.on('error', fail);
      asked.end('नमस्ते');
    });
  const { status, headers, body } = await post();
  expect([status, body, headers['set-cookie']]).toEqual([201, 'नमस्ते', ['a=1; Secure', 'b=2']]);
  expect(headers['x-origin']).toBe(`http://localhost:${app.address().port}`);
  // A name that somebody else made lead to this computer.
  expect(await post(`evil.example:${port}`)).toMatchObject({ status: 421, body: '' });
  await new Promise((done) => {
    app.close(done);
    app.closeAllConnections();
  });
  const off = await post();
  expect([off.status, off.body]).toEqual([502, 'CareSim does not answer. Is "pnpm dev" running?']);
  door.close();
});
