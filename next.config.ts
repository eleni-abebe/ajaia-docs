import type { NextConfig } from "next";

const config: NextConfig = {
  // Stops the dev server from writing AGENTS.md into the project.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Pin the root: this app may live inside a larger repository.
  turbopack: { root: __dirname },
  // Node-only packages that should be required at runtime rather than bundled.
  serverExternalPackages: ["@libsql/client", "mammoth"],
};

export default config;
