import { routePath } from '@caresim/contracts';
import express, { type Express } from 'express';

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  // The only route written by hand. S1-03 replaces it with the one built from the route list.
  app.get(routePath('/health'), (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ ok: true });
  });
  return app;
}
