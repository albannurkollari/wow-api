import type { Detail, Notifier } from "./types.ts";

import { describe, expect, it, vi } from "vitest";

import { LINKED_ALERT, MARKED_ALERT, SAMPLE_ALERT, SECTIONED_ALERT } from "./alert.fixture.ts";
import { createConsoleNotifier } from "./console.ts";
import { createNotifiers, notifyAll, notifyOrWarn, parseDetail } from "./registry.ts";

const createFakeNotifier = (
  name: string,
  send = vi.fn<Notifier["send"]>(async () => {}),
  detail: Detail = "normal",
): Notifier & { send: typeof send } => ({ name, detail, send });

describe("createNotifiers", () => {
  const factories = {
    first: () => createFakeNotifier("first"),
    second: () => createFakeNotifier("second"),
  };

  it("builds every listed notifier, ignoring spaces and empty entries", () => {
    const notifiers = createNotifiers(" first, ,second ", {}, { factories });

    expect(notifiers.map(({ name }) => name)).toEqual(["first", "second"]);
  });

  it("names the available notifiers when one is unknown", () => {
    expect(() => createNotifiers("first,sms", {}, { factories })).toThrow(
      'Unknown notifier "sms". Available: first, second',
    );
  });
});

describe("notifyAll", () => {
  it("delivers to every notifier even when one fails", async () => {
    const failing = createFakeNotifier(
      "failing",
      vi.fn<Notifier["send"]>(async () => {
        throw new Error("offline");
      }),
    );
    const working = createFakeNotifier("working");

    const failures = await notifyAll([failing, working], () => SAMPLE_ALERT);

    expect(working.send).toHaveBeenCalledWith(SAMPLE_ALERT);
    expect(failures).toEqual([{ notifier: "failing", error: new Error("offline") }]);
  });

  it("tells each notifier the report at its own detail", async () => {
    const thin = createFakeNotifier("thin", undefined, "thin");
    const verbose = createFakeNotifier("verbose", undefined, "verbose");

    await notifyAll([thin, verbose], (detail) => ({ title: detail, sections: [] }));

    expect(thin.send).toHaveBeenCalledWith({ title: "thin", sections: [] });
    expect(verbose.send).toHaveBeenCalledWith({ title: "verbose", sections: [] });
  });
});

describe("parseDetail", () => {
  it("falls back when unset and names the choices when unknown", () => {
    expect(parseDetail(undefined, "normal")).toBe("normal");
    expect(parseDetail("", "normal")).toBe("normal");
    expect(parseDetail("verbose", "normal")).toBe("verbose");
    expect(() => parseDetail("loud", "normal")).toThrow(
      'Unknown detail "loud". Available: thin, normal, verbose',
    );
  });
});

describe("createConsoleNotifier", () => {
  it("prints the title, the lines as a bullet list, and the footer", async () => {
    const log = vi.fn<(message: string) => void>();

    await createConsoleNotifier("normal", log).send(SAMPLE_ALERT);

    expect(log).toHaveBeenCalledWith("Title\n• one\n• two\nFooter");
  });

  it("prints linked text without the link", async () => {
    const log = vi.fn<(message: string) => void>();

    await createConsoleNotifier("normal", log).send(LINKED_ALERT);

    expect(log).toHaveBeenCalledWith("Title\n• Item at ≤ 5g\n• plain");
  });

  it("draws the ruler above and below each section when given one", async () => {
    const log = vi.fn<(message: string) => void>();

    await createConsoleNotifier("normal", log, "---").send(SECTIONED_ALERT);

    expect(log).toHaveBeenCalledWith(
      "Title\n---\nTailoring\n• one\n• two\n---\n\n---\nHerbalism\n• three\n---",
    );
  });

  it("lines up a table's columns, a cell over several lines on rows of its own", async () => {
    const log = vi.fn<(message: string) => void>();

    await createConsoleNotifier("normal", log).send({
      title: "Title",
      sections: [
        {
          lines: [],
          table: {
            columns: ["ID", "Realms"],
            rows: [
              ["1", "A - B\nC"],
              ["22", "D"],
            ],
          },
        },
      ],
    });

    expect(log).toHaveBeenCalledWith("Title\nID  Realms\n--  ------\n1   A - B\n    C\n22  D");
  });

  it("prints the mark, and bold text without its asterisks", async () => {
    const log = vi.fn<(message: string) => void>();

    await createConsoleNotifier("normal", log).send(MARKED_ALERT);

    expect(log).toHaveBeenCalledWith("Title\n⭐ 🔥 Item at 5g\n• plain");
  });
});

describe("notifyOrWarn", () => {
  it("delivers to the rest and tells each failure on stderr", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const offline = new Error("offline");
    const failing = createFakeNotifier(
      "failing",
      vi.fn<Notifier["send"]>(async () => {
        throw offline;
      }),
    );
    const working = createFakeNotifier("working");

    await notifyOrWarn([failing, working], () => SAMPLE_ALERT);

    expect(working.send).toHaveBeenCalledWith(SAMPLE_ALERT);
    expect(error).toHaveBeenCalledWith("⚠️ failing could not deliver the alert:", offline);
    error.mockRestore();
  });
});
