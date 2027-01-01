import type { Handlers } from '../../http/router.ts';
import type { Identity } from './service.ts';

export const identityRoutes = (identity: Identity) =>
  ({
    'auth.signIn': ({ body, browser, audit }) => identity.signIn(body, browser, audit),
    'auth.activate': ({ body, browser, audit }) => identity.activate(body, browser, audit),
    'auth.guest': ({ browser }) => identity.enterAsGuest(browser),
    'auth.signOut': ({ session, signIn, browser }) => identity.signOut(session, signIn, browser),
    'me.get': ({ session, signIn }) => identity.meNow(session, signIn),
    'me.update': ({ session, signIn, body }) => identity.update(session, signIn, body),
    'me.switch': ({ session, signIn, body }) => identity.switchTo(session, signIn, body),
    'me.changeSecret': ({ session, signIn, body, browser, audit }) =>
      identity.changeSecret(session, signIn, body, browser, audit),
    'me.sessions': ({ session, signIn }) => identity.sessions(session, signIn),
    'me.endSession': ({ session, signIn, params, browser, audit }) =>
      identity.endSession(session, signIn, params.id, browser, audit),
    'me.confirm': ({ session, signIn, body }) => identity.confirmations.ask(session, signIn, body),
    'me.consents': ({ session }) => identity.consents.list(session),
    'me.giveConsent': ({ session, body, audit }) => identity.consents.give(session, body, audit),
    'me.withdrawConsent': ({ session, params, audit }) => identity.consents.withdraw(session, params.purpose, audit),
  }) satisfies Handlers;
