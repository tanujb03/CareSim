// @vitest-environment happy-dom
import { expect, test, vi } from 'vitest';
import { type AskForCode, createConfirm, NotAPersonsClick } from './confirm.ts';
import type { NamedControl } from './list.ts';

// No screen of S1-09 has a critical control, so the test brings two.
const NAMED: Record<string, NamedControl> = {
  'people.send': { route: 'people.invite', risk: 'critical', describe: 'Invites them.' },
  'people.remove': { route: 'people.remove', risk: 'critical', describe: 'Removes them.' },
};
const call = { route: 'people.invite', path: '/api/v1/people', body: '{"people":["आशा"]}' } as const;

/** SHA-256 of these contents, and of nothing. */
const HASH = 'ca30c40fcac260f467affb11c00ad1b510baa1279070c005a5576a10ddb1fbf2';
const HASH_OF_NOTHING = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

/** A click as the page gets it. Only a browser can mark one as real, so tests/e2e/confirm.spec.ts repeats this in one. */
function click({ id = 'people.send', risk = 'critical', type = 'click', real = true } = {}): Event {
  document.body.innerHTML = `<button data-control="${id}" data-risk="${risk}"><b>Send</b></button>`;
  const event = new MouseEvent(type, { bubbles: true });
  Object.defineProperty(event, 'isTrusted', { value: real });
  document.querySelector('b')?.dispatchEvent(event);
  return event;
}
function confirming() {
  const ask = vi.fn<AskForCode>(async () => 'the-code');
  return { ask, confirm: createConfirm(ask, (id) => NAMED[id]) };
}

test('INV-10 a real click on the right button gets a code, for exactly these contents', async () => {
  const { ask, confirm } = confirming();
  expect(await confirm(click(), call)).toBe('the-code');
  expect(ask).toHaveBeenCalledExactlyOnceWith({ route: call.route, path: call.path, bodyHash: HASH });
  // Without contents, the hash of nothing (API 2.4).
  await confirm(click({ id: 'people.remove' }), { route: 'people.remove', path: '/api/v1/people/7/remove' });
  expect(ask).toHaveBeenLastCalledWith(expect.objectContaining({ bodyHash: HASH_OF_NOTHING }));
});

test('INV-10 nothing else asks for a code', async () => {
  const { ask, confirm } = confirming();
  const wrong: [string, unknown][] = [
    ['a click made by a script', click({ real: false })],
    ['a made-up object', { isTrusted: true, type: 'click', target: click().target }],
    ['another kind of event', click({ type: 'submit' })],
    ["another action's button", click({ id: 'people.remove' })],
    ['a button that is not critical on the page', click({ risk: 'safe' })],
    ['a button that is not in the list', click({ id: 'people.other' })],
  ];
  for (const [what, event] of wrong)
    await expect(confirm(event as Event, call), what).rejects.toBeInstanceOf(NotAPersonsClick);
  expect(ask).not.toHaveBeenCalled();
});

test('INV-10 one click confirms once, also when it is tried twice at the same moment', async () => {
  const { ask, confirm } = confirming();
  const event = click();
  const tried = await Promise.allSettled([confirm(event, call), confirm(event, call)]);
  expect(tried.map(({ status }) => status)).toEqual(['fulfilled', 'rejected']);
  expect(ask).toHaveBeenCalledOnce();
});
