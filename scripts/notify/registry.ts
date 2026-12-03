import type { Env } from "../env-file.ts";
import type { Detail, Notifier, Report } from "./types.ts";

import { requireEnv } from "../env-file.ts";
import { createConsoleNotifier } from "./console.ts";
import { createDiscordNotifier } from "./discord.ts";
import { DETAILS } from "./types.ts";

type NotifierFactory = (env: Env) => Notifier;

const isDetail = (value: string): value is Detail => (DETAILS as readonly string[]).includes(value);

export const parseDetail = (value: string | undefined, fallback: Detail): Detail => {
  if (value === undefined || value === "") return fallback;
  if (!isDetail(value)) {
    throw new Error(`Unknown detail "${value}". Available: ${DETAILS.join(", ")}`);
  }

  return value;
};

// Adding a receiver means adding a factory here; nothing else needs to know about it.
export const NOTIFIER_FACTORIES: Record<string, NotifierFactory> = {
  console: (env) => createConsoleNotifier(parseDetail(env.REPORT_DETAIL, "normal")),
  discord: (env) => createDiscordNotifier({ webhookUrl: requireEnv(env, "DISCORD_WEBHOOK_URL") }),
};

export const createNotifiers = (
  names: string,
  env: Env,
  factories: Record<string, NotifierFactory> = NOTIFIER_FACTORIES,
): Notifier[] =>
  names
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => {
      const factory = factories[name];
      if (!factory) {
        throw new Error(
          `Unknown notifier "${name}". Available: ${Object.keys(factories).join(", ")}`,
        );
      }

      return factory(env);
    });

export const notifyAll = async (notifiers: Notifier[], report: Report) => {
  const results = await Promise.allSettled(
    notifiers.map((notifier) => notifier.send(report(notifier.detail))),
  );

  return results.flatMap((result, index) =>
    result.status === "rejected"
      ? [{ notifier: notifiers[index].name, error: result.reason as unknown }]
      : [],
  );
};
