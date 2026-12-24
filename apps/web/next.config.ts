import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

const extensions = ['tsx', 'ts'];

/** Only for "pnpm --filter @caresim/web run phone": a build that holds the developer pages, kept apart from the real one. */
const PHONE = 'CARESIM_DEV_PAGES';

export default function config(phase: string): NextConfig {
  const forPhone = process.env[PHONE] === 'on';
  return {
    poweredByHeader: false,
    // Next.js would hold the lines of a stream back until there are enough to squeeze. Vercel squeezes pages itself.
    compress: false,
    reactStrictMode: true,
    devIndicators: false,
    // Pages called page.dev.tsx, such as /dev/components, exist only in development. An ordinary build does not hold them.
    pageExtensions: phase === PHASE_DEVELOPMENT_SERVER || forPhone ? ['dev.tsx', ...extensions] : extensions,
    ...(forPhone && { distDir: 'build-output' }),
    // Next.js would otherwise write its own AGENTS.md here. The rules for this project are in CLAUDE.md.
    agentRules: false,
    experimental: { agentUpgrade: false },
  };
}
