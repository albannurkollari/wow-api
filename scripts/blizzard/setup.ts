import type { Env } from "../env-file.ts";

import { ENV_FILE, requireEnv, saveEnvValue } from "../env-file.ts";
import { createTokenProvider } from "./auth.ts";
import { createBlizzardClient } from "./client.ts";
import { createRateLimiter } from "./rate-limiter.ts";

/** The API client every script uses, built from the keys in `.env.local`. */
export const createClientFromEnv = (env: Env, log: (message: string) => void) => {
  const tokens = createTokenProvider({
    clientId: requireEnv(env, "CLIENT_ID"),
    clientSecret: requireEnv(env, "CLIENT_SECRET"),
    log,
    // pnpm query reads the token from .env.local, so keep it fresh there.
    onRenew: (token) =>
      saveEnvValue("CURRENT_ACCESS_TOKEN", token).then(
        () => log(`🔑 Saved the new access token to ${ENV_FILE}`),
        (error: unknown) => console.error("⚠️ Could not save the access token:", error),
      ),
  });
  // Far below Blizzard's 100 per second, see docs/blizzard-api-limits.md.
  const limiter = createRateLimiter({ maxPerSecond: 5, maxConcurrent: 4 });

  return createBlizzardClient({ tokens, limiter, log });
};
