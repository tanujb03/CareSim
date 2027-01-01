import { z } from 'zod';

const secret = z.string().min(32);
// An address without a path, such as https://caresim.example: it is compared with the Origin header.
const origin = z.url({ protocol: /^https?$/ }).refine((url) => URL.canParse(url) && new URL(url).origin === url);

/**
 * The settings this server needs now (SDD 22). The names for AI and speech are in .env.example,
 * and join this list with the chapters that use them.
 */
const Settings = z.object({
  // Without a value it counts as live, so forgetting it can never open the developer pages.
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\/.+/),
  MONGODB_DB: z.string().regex(/^[\w-]{1,38}$/), // The longest name Atlas accepts.
  SESSION_SECRET: secret,
  CSRF_SECRET: secret,
  WEB_ORIGIN: origin,
  EDGE_SECRET: secret,
  FINGERPRINT_SECRET: secret,
  // Neither has a value of its own, so that nobody opens the demo without knowing it.
  DEMO_ENABLED: z.enum(['true', 'false']).transform((value) => value === 'true'),
  /** Guests in a day, and visits with Mr. Joshi in a day, for everybody together (API 8). */
  DEMO_DAILY_LIMIT: z.coerce.number().int().min(1).max(100_000),
  /** Calls of a model for the Copilot in a day, for everybody together. The rest of a free day is for visits. */
  AI_LIMIT_COPILOT: z.coerce.number().int().min(1).max(100_000).default(60),
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug', 'silent']).default('info'),
});
export type Settings = z.infer<typeof Settings>;

/** Names the settings that are wrong, never their values. */
export class SettingsError extends Error {
  constructor(names: readonly string[]) {
    super(`The API cannot start. Missing or malformed settings: ${names.join(', ')}`);
  }
}

export function readSettings(env: Readonly<Record<string, string | undefined>>): Settings {
  const read = Settings.safeParse(env);
  if (read.success) return read.data;
  throw new SettingsError([...new Set(read.error.issues.map((issue) => String(issue.path[0])))]);
}
