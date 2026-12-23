import { ROUTES } from '@caresim/contracts';
import express, { type Express } from 'express';

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  // S1-04 builds the router from the whole list. Until then, only this route answers.
  app.get(ROUTES['health.live'].path, (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ ok: true });
  });
  return app;
}
