// @vitest-environment happy-dom
import { expect, test, vi } from 'vitest';
import { type AskForCode, createConfirm, NotAPersonsClick } from './confirm.ts';
import { findControl, type NamedControl } from './list.ts';

// No screen of S1-09 has a critical control, so the test brings its own.
const NAMED: Record<string, NamedControl> = {
  'people.send': { route: 'people.invite', path: '/api/v1/people', risk: 'critical', describe: 'Invites them.' },
  'people.remove': {
    ...{ route: 'people.remove', path: '/api/v1/people/:id/remove', risk: 'critical' },
    describe: 'Removes them.',
  },
  'versions.publish': {
    ...{ route: 'versions.publish', path: '/api/v1/scenarios/:id/versions/:n/publish', risk: 'critical' },
    describe: 'Publishes it.',
  },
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
  return { ask, confirm: createConfirm(ask, (id) => findControl(id, NAMED)) };
}

test('INV-10 a real click on the right button gets a code, for exactly these contents', async () => {
  const { ask, confirm } = confirming();
  expect(await confirm(click(), call)).toBe('the-code');
  expect(ask).toHaveBeenCalledExactlyOnceWith({ route: call.route, path: call.path, bodyHash: HASH });
  // Without contents, the hash of nothing (API 2.4).
  await confirm(click({ id: 'people.remove.7' }), { route: 'people.remove', path: '/api/v1/people/7/remove' });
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

test('INV-10 a press on the button of one item confirms that item, and no other', async () => {
  const { ask, confirm } = confirming();
  const [asha, ravi] = ['0193f2a0-1111-7abc-8def-012345678901', '0193f2a0-1111-7abc-8def-012345678902'];
  const remove = (id: string) => ({ route: 'people.remove', path: `/api/v1/people/${id}/remove` }) as const;
  const publish = (id: string, n: number) =>
    ({ route: 'versions.publish', path: `/api/v1/scenarios/${id}/versions/${n}/publish` }) as const;
  const wrong = [
    ['the button of somebody else', `people.remove.${asha}`, remove(ravi)],
    ['a button that names nobody', 'people.remove', remove(ravi)],
    ['a button that names more than the call', `people.remove.${asha}.${ravi}`, remove(ravi)],
    ['only a part of the ID', `people.remove.${asha}`, remove(asha.slice(0, -1))],
    ['a call that names nobody', 'people.remove', { route: 'people.remove', path: '/api/v1/people//remove' }],
    [
      'the address of another route',
      `people.remove.${asha}`,
      { ...remove(asha), path: `/api/v1/people/${asha}/roles` },
    ],
    ['more behind the address', `people.remove.${asha}`, { ...remove(asha), path: `${remove(asha).path}?of=${ravi}` }],
    ['another address where no item is named', 'people.send', { route: 'people.invite', path: '/api/v1/people/7' }],
    ['another version', `versions.publish.${asha}.3`, publish(asha, 4)],
    ['the version without the scenario', 'versions.publish.3', publish(asha, 3)],
  ] as const;
  for (const [what, id, about] of wrong)
    await expect(confirm(click({ id }), about), what).rejects.toBeInstanceOf(NotAPersonsClick);
  expect(ask).not.toHaveBeenCalled();
  await confirm(click({ id: `people.remove.${asha}` }), remove(asha));
  // An address with two parts: both, in its order.
  await confirm(click({ id: `versions.publish.${asha}.3` }), publish(asha, 3));
  // What is chosen is in the contents, not in the address, so the button may name it.
  await confirm(click({ id: 'people.send.batch' }), call);
  expect(ask.mock.calls.map(([{ path }]) => path)).toEqual([remove(asha).path, publish(asha, 3).path, call.path]);
});

test('INV-10 one click confirms once, also when it is tried twice at the same moment', async () => {
  const { ask, confirm } = confirming();
  const event = click();
  const tried = await Promise.allSettled([confirm(event, call), confirm(event, call)]);
  expect(tried.map(({ status }) => status)).toEqual(['fulfilled', 'rejected']);
  expect(ask).toHaveBeenCalledOnce();
});
