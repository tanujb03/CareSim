import { routePath } from '@caresim/contracts';
import { z } from 'zod';

const Health = z.object({ ok: z.literal(true) });

/** Asks the API whether it is alive. No answer, or a strange one, counts as no. */
export async function apiIsAnswering(origin: string): Promise<boolean> {
  try {
    const res = await fetch(origin + routePath('/health'), { cache: 'no-store' });
    return res.ok && Health.safeParse(await res.json()).success;
  } catch {
    return false;
  }
}
