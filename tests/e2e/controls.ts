import { ROUTES } from '@caresim/contracts';
import { namedControl } from '@caresim/copilot';
import '@caresim/copilot/review';
import '@caresim/copilot/studio';
import type { Page } from '@playwright/test';

/** Whatever a person can press, fill in or reach with the Tab key. */
const INTERACTIVE = [
  ...['a[href]', 'area[href]', 'button', 'input:not([type=hidden])', 'select', 'textarea', 'summary'],
  ...['audio[controls]', 'video[controls]', 'iframe', '[contenteditable]:not([contenteditable=false])'],
  ...['button', 'link', 'checkbox', 'switch', 'radio', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio'].map(
    (role) => `[role=${role}]`,
  ),
  ...['option', 'textbox', 'searchbox', 'combobox', 'slider', 'spinbutton'].map((role) => `[role=${role}]`),
  // What a tab shows can be reached with the Tab key, and does nothing. The frame of the tabs passes the focus on to
  // one of them, and Radix puts two empty places around an open box, which keep the focus inside.
  '[tabindex]:not([tabindex^="-"]):not([role=tabpanel], [role=tablist], [data-radix-focus-guard])',
].join(',');

/**
 * What is wrong with the controls of the page as it is now (SDD 14.2). A control carries data-control and data-risk
 * only once it is registered, so reading the page is reading the list.
 */
export async function controlProblems(page: Page): Promise<string[]> {
  const found = await page.evaluate((interactive) => {
    /** React keeps what it was given beside each element. So a plain element that listens for clicks is found too. */
    const listens = (element: Element) => {
      const key = Object.keys(element).find((name) => name.startsWith('__reactProps$'));
      const props: unknown = key && Reflect.get(element, key);
      return typeof props === 'object' && props !== null && 'onClick' in props && typeof props.onClick === 'function';
    };
    return [...document.body.querySelectorAll<HTMLElement>('*')]
      .filter((element) => element.matches(interactive) || listens(element))
      .map((element) => {
        // One choice of several is registered as one control, on their frame.
        const one = element.matches('input[type=radio]') ? element.closest<HTMLElement>('fieldset') : element;
        const { control, risk } = one?.dataset ?? {};
        return { what: element.outerHTML.slice(0, 120), shared: one !== element, id: control, risk };
      });
  }, INTERACTIVE);

  const seen = new Set<string>();
  return found.flatMap(({ what, shared, id, risk }) => {
    if (id === undefined) return [`Not registered: ${what}`];
    const twice = !shared && seen.has(id) ? [`Two controls are called "${id}"`] : [];
    seen.add(id);
    const named = namedControl(id);
    if (!named) return [`Not in the control list: "${id}"`];
    const critical = named.route !== undefined && ROUTES[named.route].critical;
    const right = risk === named.risk && (risk === 'critical') === critical;
    return [...twice, ...(right ? [] : [`"${id}" says "${risk}", but its route "${named.route}" does not`])];
  });
}
