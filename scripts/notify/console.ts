import type { Detail, Notifier } from "./types.ts";

import { toText } from "./lines.ts";

export const createConsoleNotifier = (
  detail: Detail = "normal",
  log: (message: string) => void = console.log,
  /** A line drawn above and below each section, to tell long ones apart. */
  ruler?: string,
): Notifier => ({
  name: "console",
  detail,
  send: async ({ title, sections, footer, time }) => {
    const message = [title, toText(sections, undefined, ruler), footer, time?.toLocaleString()];
    // A terminal can't show Discord's bold.
    log(message.filter(Boolean).join("\n").replaceAll("**", ""));
  },
});
