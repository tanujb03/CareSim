import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';

/** The built code of packages/copilot, in a page of its own with critical buttons. Only a real browser marks clicks. */
async function open(page: Page) {
  await page.route('**/try-confirm/**', async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1);
    if (!name) {
      const body = `<!doctype html><title>Try</title><main>
        <label id="label">Send <button id="inLabel" data-control="people.send" data-risk="critical">Send</button></label>
        <form onsubmit="return false"><input id="field">
          <button id="send" data-control="people.send" data-risk="critical">Send</button></form>
        <button id="removeA" data-control="people.remove.A" data-risk="critical">Remove A</button></main>
        <script type="module">
          import { createConfirm } from './confirm.js';
          import { findControl } from './list.js';
          const list = {
            'people.send': { route: 'people.invite', path: '/api/v1/people', risk: 'critical' },
            'people.remove': { route: 'people.remove', path: '/api/v1/people/:id/remove', risk: 'critical' },
          };
          window.codes = [];
          window.refused = [];
          const confirm = createConfirm(async (about) => (window.codes.push(about), 'code'), (id) => findControl(id, list));
          window.call = { route: 'people.invite', path: '/api/v1/people', body: '{}' };
          const go = (event) => confirm(event, window.call).catch((error) => window.refused.push(error.name));
          for (const button of document.querySelectorAll('button')) button.addEventListener('click', go);
          document.forms[0].addEventListener('submit', go);
          window.go = go;
          document.body.dataset.ready = 'yes';
        </script>`;
      return route.fulfill({ contentType: 'text/html', body });
    }
    const code = await readFile(new URL(`../../packages/copilot/dist/${name}`, import.meta.url), 'utf8');
    return route.fulfill({ contentType: 'text/javascript', body: code });
  });
  await page.goto('/try-confirm/');
  await page.locator('body[data-ready=yes]').waitFor();
}
const result = (page: Page) =>
  page.evaluate(async () => {
    await new Promise((done) => setTimeout(done, 50));
    const { codes, refused } = window as unknown as { codes: { bodyHash: string }[]; refused: string[] };
    return { codes: codes.length, hash: codes[0]?.bodyHash, refused: [...new Set(refused)] };
  });

/** SHA-256 of "{}". */
const HASH = '44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a';

test("INV-10 a person's press gets a code: by mouse, by touch, by Enter and by Space", async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, baseURL: 'http://localhost:3100' });
  const presses: ((page: Page) => Promise<void>)[] = [
    (page) => page.locator('#send').click(),
    (page) => page.locator('#send').tap(),
    (page) => page.locator('#send').press('Enter'),
    (page) => page.locator('#send').press('Space'),
  ];
  for (const press of presses) {
    const page = await context.newPage();
    await open(page);
    await press(page);
    expect(await result(page)).toMatchObject({ codes: 1, hash: HASH });
    await page.close();
  }
  await context.close();
});

test('INV-10 a press made by a script gets none, in any way we know', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const get = (id: string) => document.getElementById(id) as HTMLButtonElement;
    const [send, label, field] = [get('send'), get('label'), get('field')];
    send.click();
    send.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    send.dispatchEvent(new PointerEvent('click', { bubbles: true, isPrimary: true }));
    // Imitations of a real event.
    const { go } = window as unknown as { go: (event: Event) => void };
    const scripted = new MouseEvent('click', { bubbles: true });
    send.dispatchEvent(scripted);
    const lies = { isTrusted: { value: true }, type: { value: 'click' }, target: { value: send } };
    go(Object.create(Event.prototype, lies));
    go(new Proxy(scripted, { get: (event, key) => (key === 'isTrusted' ? true : Reflect.get(event, key, event)) }));
    // Passed on to the button inside.
    label.click();
    // It would mark this "submit" as real.
    document.forms[0]?.requestSubmit(send);
    for (const type of ['keydown', 'keypress', 'keyup'])
      for (const element of [send, field])
        element.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
  });
  expect(await result(page)).toEqual({ codes: 0, hash: undefined, refused: ['NotAPersonsClick'] });
});

test('INV-10 a real press on the button of A never confirms a call about B', async ({ page }) => {
  await open(page);
  const about = (id: string) =>
    page.evaluate((path) => {
      Object.assign(window, { call: { route: 'people.remove', path } });
    }, `/api/v1/people/${id}/remove`);
  await about('B');
  await page.locator('#removeA').click();
  expect(await result(page)).toEqual({ codes: 0, hash: undefined, refused: ['NotAPersonsClick'] });
  await about('A');
  await page.locator('#removeA').click();
  expect(await result(page)).toMatchObject({ codes: 1 });
});
