import type { Notifier } from "./types.ts";

import { toTextParts } from "./lines.ts";

type DiscordNotifierOptions = {
  webhookUrl: string;
  username?: string;
  fetch?: typeof fetch;
};

// Discord rejects embeds over these lengths.
const MAX_TITLE = 256;
const MAX_DESCRIPTION = 4096;
const MAX_FOOTER = 2048;

const truncate = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

export const createDiscordNotifier = ({
  webhookUrl,
  username = "AH Watch",
  fetch: doFetch = fetch,
}: DiscordNotifierOptions): Notifier => ({
  name: "discord",
  // Read on a phone, so each listing takes one short row.
  detail: "thin",
  send: async ({ title, sections, footer, time }) => {
    const parts = toTextParts(
      sections,
      ({ text, url, suffix = "" }) => `[${text}](${url})${suffix}`,
      MAX_DESCRIPTION,
    );

    // A second message only when one can't hold it all, so a long list arrives whole instead of cut off.
    for (const [index, description] of parts.entries()) {
      const isLast = index === parts.length - 1;
      const embed = {
        title: truncate(
          parts.length > 1 ? `${title} (${index + 1}/${parts.length})` : title,
          MAX_TITLE,
        ),
        description: truncate(description, MAX_DESCRIPTION),
        ...(isLast && footer && { footer: { text: truncate(footer, MAX_FOOTER) } }),
        // Discord shows this in each reader's own time zone, next to the footer.
        ...(isLast && time && { timestamp: time.toISOString() }),
      };
      const response = await doFetch(webhookUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, embeds: [embed] }),
      });

      if (!response.ok) {
        throw new Error(`Discord webhook failed: ${response.status} ${await response.text()}`);
      }
    }
  },
});
