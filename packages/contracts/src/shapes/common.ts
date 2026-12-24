import { z } from 'zod';
import { LIMITS, RAW_LENGTH_FACTOR } from '../limits.ts';

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Length as a person sees it, with a cap on what one character can hide. Stops counting once it is over the limit. */
function longerThan(text: string, max: number): boolean {
  if (text.length <= max) return false; // Never more characters than code units.
  if (text.length > max * RAW_LENGTH_FACTOR) return true;
  let seen = 0;
  for (const _ of segmenter.segment(text)) if (++seen > max) return true;
  return false;
}

/** Text a person writes: something in it, and not too long. */
export const words = (max: number) =>
  z
    .string()
    .regex(/\S/)
    .refine((text) => !longerThan(text, max), { error: `At most ${max} characters` })
    .describe(`At most ${max} characters, counted as a person sees them`);

/** Text that may be empty, such as the value of an empty box. */
export const maybeEmpty = (max: number) =>
  z
    .string()
    .refine((text) => !longerThan(text, max), { error: `At most ${max} characters` })
    .describe(`At most ${max} characters, counted as a person sees them. May be empty`);

/** Text the server writes. */
export const line = z.string();

export const Id = z.uuidv7();
/** A moment, in UTC. */
export const At = z.iso.datetime();
/** A day without a time: the day in India (API 1). Made from a moment by day.ts, and nowhere else. */
export const Day = z.iso.date();
export const count = z.int().min(0);
export const rev = z.int().min(0);
/** A turn number, counted from 1. */
export const turn = z.int().min(1);
export const versionNumber = z.int().min(1);
export const mood = z.int().min(1).max(5);

/** The short name of a thing in a scenario, such as "asked_permission" or "looks_up". */
export const key = z.string().regex(/^[a-z][a-z0-9_]{0,59}$/);

/** A language tag, such as "en", "mr" or "hi-Latn" (Hinglish). A new language needs no code change (SDD 15.3). */
export const Language = z.string().regex(/^[a-z]{2,3}(-[A-Z][a-z]{3})?$/);
export const languages = z.array(Language).min(1).max(LIMITS.languages);
const isLanguage = (name: string) => Language.safeParse(name).success;

/** Wording by language. English is always present. */
export const text = (max: number) =>
  z
    .object({ en: words(max) })
    .catchall(words(max))
    .refine((t) => Object.keys(t).every(isLanguage), { error: 'Not a language' });

/** Something for each language, English not required. */
export const byLanguage = <T extends z.ZodType>(value: T) =>
  z.record(z.string(), value).refine((t) => Object.keys(t).every(isLanguage), { error: 'Not a language' });

/** A person or thing, named so that the page need not ask again. */
export const Ref = z.strictObject({ id: Id, name: line });

export const pageOf = <T extends z.ZodType>(item: T) =>
  z.strictObject({ items: z.array(item), next: z.string().optional() });
export const listOf = <T extends z.ZodType>(item: T) => z.strictObject({ items: z.array(item) });

/** The query of every list that comes in pages (API 1). */
export const paging = {
  limit: z.coerce.number().int().min(1).max(LIMITS.pageMax).default(LIMITS.pageSize),
  cursor: z.string().optional(),
};
export const search = words(LIMITS.name).optional();

export const Mode = z.enum(['guided', 'independent', 'free']);
export const CameraLevel = z.enum(['off', 'presence', 'presence_photo']);
export const EndingKind = z.enum(['good', 'partial', 'poor', 'safety']);
