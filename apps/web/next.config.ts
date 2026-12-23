import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Next.js would otherwise write its own AGENTS.md here. The rules for this project are in CLAUDE.md.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
