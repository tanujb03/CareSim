// Stands in for the API: it says which headers reached it, and answers with a slow stream. For proxy.spec.ts.
import { createServer } from 'node:http';

const LINES = 4;
const PAUSE_MS = 400;

createServer((req, res) => {
  if (req.url === '/api/v1/stream') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    let n = 0;
    const send = () => {
      n += 1;
      res.write(`data: ${n}\n\n`);
      if (n === LINES) res.end();
      else setTimeout(send, PAUSE_MS);
    };
    send();
    return;
  }
  res.setHeader('set-cookie', ['cs_session=one; Path=/; HttpOnly; Secure', 'cs_device=two; Path=/; HttpOnly; Secure']);
  const chunks = [];
  req.on('data', (chunk) => chunks.push(chunk));
  req.on('end', () => {
    res.writeHead(200, { 'content-type': 'application/json' });
    const body = Buffer.concat(chunks).toString();
    res.end(JSON.stringify({ method: req.method, url: req.url, headers: req.headers, body }));
  });
}).listen(Number(process.env.PORT));
