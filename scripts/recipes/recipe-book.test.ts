import { describe, expect, it } from "vitest";

import { buildOkResponse, createFakeClient } from "../blizzard/api.fixture.ts";
import { createRecipeBook } from "./recipe-book.ts";

const ERENNDRIEL = { name: "Erenndriel", realm: "Ravencrest" };
const PROFILE = "/character/ravencrest/erenndriel/professions";

const recipe = (id: number, name: string) => ({ id, name });
const tier = (id: number, name: string, known: { id: number; name: string }[] = []) => ({
  tier: { id, name },
  known_recipes: known,
});
const catalogueItem = (id: number, name: string, profession: string, stackable = false) => ({
  data: {
    id,
    name: { en_GB: name, de_DE: "…" },
    item_subclass: { name: { en_GB: profession } },
    is_stackable: stackable,
  },
});
const item = (type?: string) =>
  buildOkResponse({ preview_item: type ? { binding: { type } } : {} });

type Queue = ReturnType<typeof createFakeClient>["queue"];

const queueCharacter = (queue: Queue) => {
  queue(
    PROFILE,
    buildOkResponse({
      primaries: [
        {
          profession: { id: 197, name: "Tailoring" },
          tiers: [
            tier(2506, "Classic Tailoring", [recipe(9, "Linen Bandage")]),
            tier(2900, "Midnight Tailoring", [recipe(1, "Known Thread")]),
          ],
        },
      ],
      secondaries: [
        { profession: { id: 185, name: "Cooking" }, tiers: [tier(2950, "Midnight Cooking")] },
      ],
    }),
  );
  queue(
    "/profession/197/skill-tier/2900",
    buildOkResponse({
      categories: [
        {
          recipes: [
            recipe(1, "Known Thread"),
            recipe(2, "Sunfire Silk Spellthread"),
            recipe(3, "Bound Robe"),
            recipe(4, "Warband Curtains"),
          ],
        },
        { recipes: [recipe(5, "Trainer Only Recipe")] },
      ],
    }),
  );
  queue(
    "/profession/185/skill-tier/2950",
    buildOkResponse({ categories: [{ recipes: [recipe(10, "Sweet-And-Sour Skewers")] }] }),
  );
  queue("/item/258123", item());
  queue("/item/300", item("ON_ACQUIRE"));
  queue("/item/301", item("TO_ACCOUNT"));
  queue("/item/278331", item());
};

const setup = () => {
  const { client, get, queue } = createFakeClient();
  queueCharacter(queue);
  queue(
    "/search/item",
    buildOkResponse({
      results: [
        catalogueItem(100, "Pattern: Known Thread", "Tailoring"),
        catalogueItem(258123, "Pattern: Sunfire Silk Spellthread", "Tailoring"),
        catalogueItem(300, "Pattern: Bound Robe", "Tailoring"),
        catalogueItem(301, "Pattern: Warband Curtains", "Tailoring"),
        catalogueItem(400, "Plans: Sunfire Silk Spellthread", "Blacksmithing"),
        catalogueItem(278331, "Recipe: Sweet-And-Sour Skewers", "Cooking", true),
      ],
    }),
  );

  return { client, get, queue };
};

describe("createRecipeBook", () => {
  it("finds the tradable recipe items a character hasn't learnt, per profession of the expansion", async () => {
    const { client } = setup();
    const book = createRecipeBook(client, { expansion: "Midnight" });

    expect(await book.needsOf(ERENNDRIEL)).toEqual([
      {
        profession: "Tailoring",
        unlearnt: [{ id: 258123, name: "Pattern: Sunfire Silk Spellthread", commodity: false }],
        learntItemIds: new Set([100]),
      },
      {
        profession: "Cooking",
        unlearnt: [{ id: 278331, name: "Recipe: Sweet-And-Sour Skewers", commodity: true }],
        learntItemIds: new Set(),
      },
    ]);
  });

  it("finds every item teaching a known recipe of the expansion, in every profession", async () => {
    const { client, queue } = createFakeClient();
    queue(
      PROFILE,
      buildOkResponse({
        primaries: [
          {
            profession: { id: 197, name: "Tailoring" },
            tiers: [tier(2900, "Midnight Tailoring", [recipe(1, "Known Thread")])],
          },
        ],
        secondaries: [
          {
            profession: { id: 185, name: "Cooking" },
            tiers: [
              tier(2541, "Dragon Isles Cooking", [recipe(7, "Old Stew")]),
              tier(2950, "Midnight Cooking", [recipe(10, "Sweet-And-Sour Skewers")]),
            ],
          },
        ],
      }),
    );
    queue(
      "/search/item",
      buildOkResponse({
        results: [
          catalogueItem(100, "Pattern: Known Thread", "Tailoring"),
          catalogueItem(275273, "Recipe: Sweet-And-Sour Skewers", "Cooking"),
          catalogueItem(278331, "Recipe: Sweet-And-Sour Skewers", "Cooking"),
        ],
      }),
    );
    const book = createRecipeBook(client, { expansion: "Midnight" });

    expect(await book.learntOf(ERENNDRIEL)).toEqual([
      { profession: "Tailoring", learntItemIds: new Set([100]) },
      { profession: "Cooking", learntItemIds: new Set([275273, 278331]) },
    ]);
  });

  it("reads the recipe catalogue page by page, once for every character", async () => {
    const { client, get, queue } = setup();
    queue(
      "/search/item",
      buildOkResponse({ results: [catalogueItem(500, "Pattern: Extra", "Tailoring")] }),
    );
    queueCharacter(queue);
    const book = createRecipeBook(client, { expansion: "Midnight", pageSize: 6 });

    await book.needsOf(ERENNDRIEL);
    await book.needsOf(ERENNDRIEL);

    const searches = get.mock.calls.filter(([path]) => path === "/search/item");
    expect(searches.map(([, options]) => options)).toEqual([
      {
        namespace: "static",
        query: { "item_class.id": "9", orderby: "id", _pageSize: "6", id: "[1,]" },
      },
      {
        namespace: "static",
        query: { "item_class.id": "9", orderby: "id", _pageSize: "6", id: "[278332,]" },
      },
    ]);
  });
});
