import { openApi } from '@caresim/contracts/openapi';
import { Router } from 'express';

const safe = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const json = (value: unknown) => `<pre>${safe(JSON.stringify(value, null, 2))}</pre>`;

const STYLE = `body{font:17px/1.5 system-ui;max-width:70rem;margin:2rem auto;padding:0 1rem}
summary{cursor:pointer;padding:.25rem 0}code{font-size:1rem}pre{overflow:auto;padding:1rem;border:1px solid}`;

/** For developers only: what the route list says, on one page. Off outside development. */
export function docs(): Router {
  const api = openApi();
  const routes = Object.entries(api.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, o]) => ({ path, method, o: o as Record<string, unknown> })),
  );
  const groups = api.tags.map(({ name }) => {
    const inGroup = routes.filter(({ o }) => (o.tags as string[]).includes(name));
    const items = inGroup.map(({ path, method, o }) => {
      const marks = [
        String(o['x-roles']).replaceAll(',', ', '),
        o['x-critical'] ? 'critical' : '',
        o['x-copilot'] === 'never' ? 'never for the Copilot' : '',
        o['x-device'] ? 'active device' : '',
        o['x-guests'] ? '' : 'closed to guests',
      ];
      return `<details class="route"><summary><b>${safe(String(o.operationId))}</b>
        <code>${method.toUpperCase()} ${safe(path)}</code> ${safe(marks.filter(Boolean).join('; '))}</summary>${json(o)}</details>`;
    });
    return `<section><h2>${safe(name)} (${inGroup.length})</h2>${items.join('')}</section>`;
  });
  const shapes = Object.entries(api.components.schemas).map(
    ([name, shape]) => `<details><summary><b>${safe(name)}</b></summary>${json(shape)}</details>`,
  );
  const page = `<!doctype html><html lang="en"><meta charset="utf-8"><title>CareSim API</title><style>${STYLE}</style>
    <h1>CareSim API</h1><p>${routes.length} routes in ${groups.length} groups. <a href="/api/docs/openapi.json">As OpenAPI</a></p>
    ${groups.join('')}<section><h2>Shapes</h2>${shapes.join('')}</section></html>`;

  const router = Router();
  router.get('/api/docs', (_req, res) => void res.type('html').send(page));
  router.get('/api/docs/openapi.json', (_req, res) => void res.json(api));
  return router;
}
