/** Only that this tab has let a guest in, so that the landing page never waits for the server to say so. */
const GUEST = 'caresim.guest';

export function markGuest(): void {
  try {
    sessionStorage.setItem(GUEST, 'yes');
  } catch {
    // Some browsers allow no storage. Then the page asks the server who is here.
  }
}
export function forgetGuest(): void {
  try {
    sessionStorage.removeItem(GUEST);
  } catch {
    // Then nothing was noted either.
  }
}
export function wasGuest(): boolean {
  try {
    return sessionStorage.getItem(GUEST) !== null;
  } catch {
    return false;
  }
}
