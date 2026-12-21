import { describe, expect, it, vi } from "vitest";

import { nthCall } from "../mock.fixture.ts";
import { LINKED_ALERT, MARKED_ALERT, SAMPLE_ALERT, SECTIONED_ALERT } from "./alert.fixture.ts";
import { createDiscordNotifier } from "./discord.ts";

const WEBHOOK_URL = "https://discord.com/api/webhooks/1/token";
const BARE_ALERT = { title: "Title", sections: [] };

const setup = (response = new Response(null, { status: 204 })) => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => response);
  const notifier = createDiscordNotifier({ webhookUrl: WEBHOOK_URL, fetch });
  const sentBody = () => JSON.parse(nthCall(fetch)[1]?.body as string);

  return { notifier, fetch, sentBody };
};

describe("createDiscordNotifier", () => {
  it("posts the alert to the webhook as an embed", async () => {
    const { notifier, fetch, sentBody } = setup();

    await notifier.send(SAMPLE_ALERT);

    expect(nthCall(fetch)[0]).toBe(WEBHOOK_URL);
    expect(sentBody()).toEqual({
      username: "AH Watch",
      embeds: [{ title: "Title", description: "• one\n• two", footer: { text: "Footer" } }],
    });
  });

  it("turns linked text into a clickable link", async () => {
    const { notifier, sentBody } = setup();

    await notifier.send(LINKED_ALERT);

    expect(sentBody().embeds[0].description).toBe(
      "• [Item](https://www.wowhead.com/item=1) at ≤ 5g\n• plain",
    );
  });

  it("keeps the bold text and puts the bullet, then the mark, before the link", async () => {
    const { notifier, sentBody } = setup();

    await notifier.send(MARKED_ALERT);

    expect(sentBody().embeds[0].description).toBe(
      "⭐ 🔥 [Item](https://www.wowhead.com/item=1) at **5g**\n• **plain**",
    );
  });

  it("indents a line's details under it, each on a row of its own", async () => {
    const { notifier, sentBody } = setup();

    await notifier.send({
      title: "Title",
      sections: [
        {
          lines: [
            {
              text: "Item",
              url: "https://www.wowhead.com/item=1",
              suffix: " (M: 5g)",
              details: ["**where:** A → B", "**price:** 4g → 5g"],
            },
          ],
        },
      ],
    });

    expect(sentBody().embeds[0].description).toBe(
      "• [Item](https://www.wowhead.com/item=1) (M: 5g)\n   **where:** A → B\n   **price:** 4g → 5g",
    );
  });

  it("puts a section's divider between its lines, not after its heading or last line", async () => {
    const { notifier, sentBody } = setup();

    await notifier.send({
      title: "Title",
      sections: [{ heading: "Tailoring", divider: "───", lines: ["one", "two", "three"] }],
    });

    expect(sentBody().embeds[0].description).toBe("**Tailoring**\n• one\n───\n• two\n───\n• three");
  });

  it("puts every section in one message under its bold heading", async () => {
    const { notifier, fetch, sentBody } = setup();

    await notifier.send(SECTIONED_ALERT);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(sentBody().embeds[0].description).toBe(
      "**Tailoring**\n• one\n• two\n\n**Herbalism**\n• three",
    );
  });

  it("sends a table as plain messages, which get the chat's full width, its header over each part", async () => {
    const { notifier, fetch } = setup();
    const rows = Array.from({ length: 300 }, (_, index) => [`realm ${index}`, "x".repeat(20)]);

    await notifier.send({
      title: "Realms",
      sections: [{ heading: "Table", lines: [], table: { columns: ["Name", "Note"], rows } }],
      footer: "Footer",
      time: new Date("2026-11-15T19:22:12Z"),
    });

    const bodies = fetch.mock.calls.map(([, init]) => JSON.parse(init?.body as string));
    const contents = bodies.map(({ content }) => content as string);
    expect(bodies.every((body) => !("embeds" in body) && body.username === "AH Watch")).toBe(true);
    expect(contents.length).toBeGreaterThan(1);
    expect(contents[0]).toMatch(
      /^\*\*Realms\*\*\n\n\*\*Table\*\*\n\n```\nName       Note\n---------  -+\nrealm 0    x{20}\n/,
    );
    for (const content of contents) expect(content.length).toBeLessThanOrEqual(2000);
    for (const content of contents.filter((content) => content.includes("```"))) {
      expect(content).toMatch(/```\nName {7}Note\n[\s\S]*\n```/);
    }
    expect(contents.at(-1)).toMatch(/-# Footer · <t:1794770532:f>$/);
  });

  it("leaves the footer out when there is none", async () => {
    const { notifier, sentBody } = setup();

    await notifier.send(BARE_ALERT);

    expect(sentBody().embeds[0]).not.toHaveProperty("footer");
  });

  it("sends the time for Discord to show in the reader's time zone", async () => {
    const { notifier, sentBody } = setup();

    await notifier.send({ ...BARE_ALERT, time: new Date("2026-11-15T19:22:12Z") });

    expect(sentBody().embeds[0].timestamp).toBe("2026-11-15T19:22:12.000Z");
  });

  it("trims text to Discord's embed limits", async () => {
    const { notifier, sentBody } = setup();

    await notifier.send({ title: "t".repeat(300), sections: [{ lines: ["d".repeat(5000)] }] });

    const [embed] = sentBody().embeds;
    expect(embed.title).toHaveLength(256);
    expect(embed.description).toHaveLength(4096);
    expect(embed.description.endsWith("…")).toBe(true);
  });

  it("only splits into a second message when one can't hold it, between sections first", async () => {
    const { notifier, fetch } = setup();
    const row = "r".repeat(1500);

    await notifier.send({
      title: "Title",
      sections: [
        { heading: "A", lines: [`1${row}`, `2${row}`] },
        { heading: "B", lines: [`3${row}`] },
      ],
      footer: "Footer",
      time: new Date("2026-11-15T19:22:12Z"),
    });

    const embeds = fetch.mock.calls.map(([, init]) => JSON.parse(init?.body as string).embeds[0]);
    expect(embeds).toEqual([
      { title: "Title (1/2)", description: `**A**\n• 1${row}\n• 2${row}` },
      {
        title: "Title (2/2)",
        description: `**B**\n• 3${row}`,
        footer: { text: "Footer" },
        timestamp: "2026-11-15T19:22:12.000Z",
      },
    ]);
  });

  it("splits a section too long for one message between its rows", async () => {
    const { notifier, fetch } = setup();
    const row = "r".repeat(2000);

    await notifier.send({
      title: "Title",
      sections: [{ lines: [`1${row}`, `2${row}`, `3${row}`] }],
    });

    const descriptions = fetch.mock.calls.map(
      ([, init]) => JSON.parse(init?.body as string).embeds[0].description,
    );
    expect(descriptions).toEqual([`• 1${row}\n• 2${row}`, `• 3${row}`]);
  });

  it("fails with Discord's reason when the webhook rejects the message", async () => {
    const { notifier } = setup(new Response('{"message": "Unknown Webhook"}', { status: 404 }));

    await expect(notifier.send(BARE_ALERT)).rejects.toThrow(
      'Discord webhook failed: 404 {"message": "Unknown Webhook"}',
    );
  });
});
