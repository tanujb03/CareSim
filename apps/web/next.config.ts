import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

const extensions = ['tsx', 'ts'];

export default function config(phase: string): NextConfig {
  return {
    poweredByHeader: false,
    // Next.js would hold the lines of a stream back until there are enough to squeeze. Vercel squeezes pages itself.
    compress: false,
    reactStrictMode: true,
    devIndicators: false,
    // Pages called page.dev.tsx, such as /dev/components, exist only in development. The built app does not hold them.
    pageExtensions: phase === PHASE_DEVELOPMENT_SERVER ? ['dev.tsx', ...extensions] : extensions,
    // Next.js would otherwise write its own AGENTS.md here. The rules for this project are in CLAUDE.md.
    agentRules: false,
    experimental: { agentUpgrade: false },
  };
}
