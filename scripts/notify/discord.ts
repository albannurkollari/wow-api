import type { Alert, Notifier } from "./types.ts";

import { pack, toTextParts } from "./lines.ts";

type DiscordNotifierOptions = {
  webhookUrl: string;
  username?: string;
  fetch?: typeof fetch;
};

// Discord rejects embeds and messages over these lengths.
const MAX_TITLE = 256;
const MAX_DESCRIPTION = 4096;
const MAX_FOOTER = 2048;
const MAX_CONTENT = 2000;

const PART_SEPARATOR = "\n\n";

// Only a code block keeps a table's columns lined up, in a monospace font.
const codeBlock = (text: string) => `\`\`\`\n${text}\n\`\`\``;

const renderLink = ({ text, url, suffix = "" }: { text: string; url: string; suffix?: string }) =>
  `[${text}](${url})${suffix}`;

const truncate = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

/** Each embed holding as much as one can, the title on each and the footer on the last. */
const toEmbeds = ({ title, sections, footer, time }: Alert) => {
  const parts = toTextParts(sections, renderLink, MAX_DESCRIPTION, codeBlock);

  return parts.map((description, index) => {
    const isLast = index === parts.length - 1;
    return {
      embeds: [
        {
          title: truncate(
            parts.length > 1 ? `${title} (${index + 1}/${parts.length})` : title,
            MAX_TITLE,
          ),
          description: truncate(description, MAX_DESCRIPTION),
          ...(isLast && footer && { footer: { text: truncate(footer, MAX_FOOTER) } }),
          // Discord shows this in each reader's own time zone, next to the footer.
          ...(isLast && time && { timestamp: time.toISOString() }),
        },
      ],
    };
  });
};

/** Plain messages: the bold title first, the footer in small print last. */
const toMessages = ({ title, sections, footer, time }: Alert) => {
  const small = [footer, time && `<t:${Math.floor(time.getTime() / 1000)}:f>`]
    .filter(Boolean)
    .join(" · ");
  const pieces = [
    `**${truncate(title, MAX_TITLE)}**`,
    ...toTextParts(sections, renderLink, MAX_CONTENT, codeBlock),
    ...(small ? [`-# ${truncate(small, MAX_FOOTER)}`] : []),
  ];

  return pack(pieces, PART_SEPARATOR, MAX_CONTENT).map((content) => ({
    content: truncate(content, MAX_CONTENT),
  }));
};

export const createDiscordNotifier = ({
  webhookUrl,
  username = "AH Watch",
  fetch: doFetch = fetch,
}: DiscordNotifierOptions): Notifier => ({
  name: "discord",
  // Read on a phone, so each listing takes one short row.
  detail: "thin",
  send: async (alert) => {
    // An embed is only about 55 monospace characters wide, so a table's rows would wrap there;
    // a plain message gets the chat's whole width.
    const hasTable = alert.sections.some(({ table }) => table);
    const messages = hasTable ? toMessages(alert) : toEmbeds(alert);

    // A second message only when one can't hold it all, so a long list arrives whole instead of cut off.
    for (const message of messages) {
      const response = await doFetch(webhookUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, ...message }),
      });

      if (!response.ok) {
        throw new Error(`Discord webhook failed: ${response.status} ${await response.text()}`);
      }
    }
  },
});
