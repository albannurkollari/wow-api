import type { Alert } from "./types.ts";

export const SAMPLE_ALERT: Alert = {
  title: "Title",
  sections: [{ lines: ["one", "two"] }],
  footer: "Footer",
};

export const LINKED_ALERT: Alert = {
  title: "Title",
  sections: [
    {
      lines: [{ text: "Item", url: "https://www.wowhead.com/item=1", suffix: " at ≤ 5g" }, "plain"],
    },
  ],
};

/** Discord markdown, with a mark before the link and a bullet of its own. */
export const MARKED_ALERT: Alert = {
  title: "Title",
  sections: [
    {
      lines: [
        {
          bullet: "⭐",
          prefix: "🔥",
          text: "Item",
          url: "https://www.wowhead.com/item=1",
          suffix: " at **5g**",
        },
        "**plain**",
      ],
    },
  ],
};

export const SECTIONED_ALERT: Alert = {
  title: "Title",
  sections: [
    { heading: "Tailoring", lines: ["one", "two"] },
    { heading: "Herbalism", lines: ["three"] },
  ],
};
