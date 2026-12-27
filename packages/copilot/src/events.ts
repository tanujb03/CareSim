// The page hears the same events as from a real person, in the same order (SDD 14.3). None of them is marked as real by
// the browser, so no code for a critical act can ever come from here (SDD 14.5, confirm.ts).

type Point = { x: number; y: number };

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]';

/** One press with a mouse at this place. */
export function press(element: HTMLElement, { x, y }: Point): void {
  const about = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, detail: 1 };
  const pointer = { ...about, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  element.dispatchEvent(new PointerEvent('pointerover', pointer));
  element.dispatchEvent(new PointerEvent('pointermove', pointer));
  // A page that answers to the pointer itself, such as a menu, takes the mouse and the focus away from the browser.
  const mouse = element.dispatchEvent(new PointerEvent('pointerdown', { ...pointer, buttons: 1 }));
  if (mouse && element.dispatchEvent(new MouseEvent('mousedown', { ...about, buttons: 1 })))
    element.closest<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true });
  element.dispatchEvent(new PointerEvent('pointerup', pointer));
  if (mouse) element.dispatchEvent(new MouseEvent('mouseup', about));
  element.dispatchEvent(new PointerEvent('click', pointer));
}

export type Typable = HTMLInputElement | HTMLTextAreaElement;
const NOT_TYPED = ['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'image', 'range', 'color', 'hidden'];
export const isTypable = (element: HTMLElement): element is Typable =>
  element instanceof HTMLTextAreaElement ||
  (element instanceof HTMLInputElement && !NOT_TYPED.includes(element.type) && !element.readOnly);

/** React watches the value of a field. Only the browser's own way of setting it lets the page notice a change. */
function setValue(field: Typable | HTMLSelectElement, value: string): void {
  const own = [HTMLInputElement, HTMLTextAreaElement, HTMLSelectElement].find((kind) => field instanceof kind);
  const setter = own && Object.getOwnPropertyDescriptor(own.prototype, 'value')?.set;
  setter?.call(field, value);
}

/** One key, or a whole text at once. The field then holds "value". */
export function type(field: Typable, value: string, key: string): void {
  const typed = { bubbles: true, cancelable: true, composed: true };
  const input = { ...typed, data: key, inputType: 'insertText' };
  field.dispatchEvent(new KeyboardEvent('keydown', { ...typed, key }));
  if (field.dispatchEvent(new InputEvent('beforeinput', input))) {
    setValue(field, value);
    field.dispatchEvent(new InputEvent('input', { ...input, cancelable: false }));
  }
  field.dispatchEvent(new KeyboardEvent('keyup', { ...typed, key }));
}

export function choose(select: HTMLSelectElement, value: string): void {
  setValue(select, value);
  for (const name of ['input', 'change']) select.dispatchEvent(new Event(name, { bubbles: true }));
}

/** Closes what is open above the page, such as a calendar. */
export function closeWhatIsOpen(): void {
  const key = { key: 'Escape', bubbles: true, cancelable: true, composed: true };
  (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', key));
}
