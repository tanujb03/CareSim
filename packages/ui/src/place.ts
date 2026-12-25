/**
 * Where a menu or a calendar is put: on top of everything, but still inside the page's main part, so that somebody who
 * moves from landmark to landmark finds it.
 */
export const insideMain = (): HTMLElement | null =>
  typeof document === 'undefined' ? null : document.querySelector('main');
