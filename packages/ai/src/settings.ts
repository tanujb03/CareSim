import { isAccount, isProvider, needsAccount, PROVIDERS, type ProviderName } from './providers.ts';

/** The six jobs of SDD 10.1. */
export const JOBS = ['listener', 'patient', 'picker', 'debrief', 'copilot', 'drafter'] as const;
export type Job = (typeof JOBS)[number];

export type Link = { readonly provider: ProviderName; readonly model: string };
export type AiSettings = {
  /** Who is asked first, second and so on. Empty: this job has no AI. */
  readonly chains: Readonly<Record<Job, readonly Link[]>>;
  readonly keys: Readonly<Partial<Record<ProviderName, string>>>;
  /** Whose account it is, for a provider that wants to know. */
  readonly accounts?: Readonly<Partial<Record<ProviderName, string>>>;
  /** Calls in a day for each model of a provider. */
  readonly limits: Readonly<Partial<Record<ProviderName, number>>>;
  /** Who may get what a person types or says (SDD 18), among those whose terms allow it: see `mayHavePeoplesWords`. */
  readonly forPeople: readonly ProviderName[];
};
type Env = Readonly<Record<string, string | undefined>>;

const listIn = (text: string | undefined) => (text ?? '').split(',').flatMap((one) => one.trim() || []);

/**
 * AI_CHAIN_PATIENT="groq:openai/gpt-oss-120b, groq:qwen/qwen3.8-27b", AI_KEY_GROQ, AI_LIMIT_GROQ=100, AI_FOR_PEOPLE=groq.
 * Gives the names of the settings that are wrong, never their values. Without any of them there is no AI, and that is
 * right too. A provider in a chain needs a key and a limit: without a limit a mistake could cost money (INV-18). Cloudflare
 * needs AI_ACCOUNT_CLOUDFLARE as well.
 */
export function readAiSettings(env: Env): { readonly settings: AiSettings; readonly wrong: readonly string[] } {
  const wrong = new Set<string>();
  const chainOf = (job: Job): Link[] => {
    const name = `AI_CHAIN_${job.toUpperCase()}`;
    return listIn(env[name]).flatMap((one) => {
      const [provider = '', ...rest] = one.split(':');
      const model = rest.join(':').trim();
      if (isProvider(provider) && model) return [{ provider, model }];
      wrong.add(name);
      return [];
    });
  };
  const chains = Object.fromEntries(JOBS.map((job) => [job, chainOf(job)])) as Record<Job, Link[]>;
  const keys: Partial<Record<ProviderName, string>> = {};
  const limits: Partial<Record<ProviderName, number>> = {};
  const accounts: Partial<Record<ProviderName, string>> = {};
  for (const provider of new Set(JOBS.flatMap((job) => chains[job].map((link) => link.provider)))) {
    const [keyName, limitName] = [`AI_KEY_${provider.toUpperCase()}`, `AI_LIMIT_${provider.toUpperCase()}`];
    const key = env[keyName]?.trim();
    if (key) keys[provider] = key;
    else wrong.add(keyName);
    const limit = Number(env[limitName] || Number.NaN);
    if (Number.isInteger(limit) && limit >= 0) limits[provider] = limit;
    else wrong.add(limitName);
    if (!needsAccount(provider)) continue;
    const accountName = `AI_ACCOUNT_${provider.toUpperCase()}`;
    const account = env[accountName]?.trim();
    if (isAccount(account)) accounts[provider] = account;
    else wrong.add(accountName);
  }
  const forPeople = listIn(env['AI_FOR_PEOPLE'] ?? 'groq').flatMap((name) => {
    if (isProvider(name) && PROVIDERS[name].forPeople) return [name];
    wrong.add('AI_FOR_PEOPLE');
    return [];
  });
  return { settings: { chains, keys, accounts, limits, forPeople }, wrong: [...wrong] };
}

/** Both have to say yes: the list in the code, and the settings. So one mistake alone sends nothing. */
export const mayHavePeoplesWords = ({ forPeople }: Pick<AiSettings, 'forPeople'>, provider: ProviderName): boolean =>
  PROVIDERS[provider].forPeople && forPeople.includes(provider);

/** Those that stand in the chain of a job and are never asked there, because it is about what people say. */
export const leftOutForPeople = (settings: AiSettings, jobs: readonly Job[]): readonly ProviderName[] => [
  ...new Set(
    jobs
      .flatMap((job) => settings.chains[job].map(({ provider }) => provider))
      .filter((one) => !mayHavePeoplesWords(settings, one)),
  ),
];
