import { z } from 'zod';
import { createApp } from './app.ts';

const settings = z.object({ PORT: z.coerce.number().int().min(1).max(65535).default(4000) }).safeParse(process.env);
if (!settings.success) {
  console.error(
    `The API cannot start. Check these settings: ${settings.error.issues.map((i) => i.path.join('.')).join(', ')}`,
  );
  process.exit(1);
}

const app = createApp();
// Loaded only here, so the API pages cost the live server nothing.
if (process.env.NODE_ENV === 'development') app.use((await import('./docs.ts')).docs());

const server = app.listen(settings.data.PORT, (error) => {
  if (error) {
    console.error(`The API cannot start: ${error.message}`);
    process.exit(1);
  }
  console.log(`API on port ${settings.data.PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => process.exit(0)));
}
