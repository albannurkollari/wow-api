import type { BlizzardClient } from "../blizzard/client.ts";
import type { Character } from "./characters.ts";

import { getData } from "../blizzard/client.ts";
import { professionsPath } from "./characters.ts";

type Ref = { id: number; name: string };
// Search results carry every locale, so English is always there.
type Localized = Record<"en_GB", string>;
type Profile = {
  primaries?: { profession: Ref; tiers?: { tier: Ref; known_recipes?: Ref[] }[] }[];
  secondaries?: Profile["primaries"];
};
type SkillTier = { categories?: { recipes?: Ref[] }[] };
type SearchPage = {
  results: {
    data: {
      id: number;
      name: Localized;
      item_subclass: { name: Localized };
      is_stackable: boolean;
    };
  }[];
};
type Item = { preview_item?: { binding?: { type: string } } };

export type RecipeItem = { id: number; name: string; commodity: boolean };

/** What one profession still lacks, and which of its recipe items are already learnt. */
export type ProfessionNeeds = {
  profession: string;
  unlearnt: RecipeItem[];
  learntItemIds: ReadonlySet<number>;
};

type CatalogueItem = RecipeItem & { profession: string };

const RECIPE_ITEM_CLASS = "9";
// Bound on pickup or to the Warband, a recipe item can never reach the auction house.
const TRADABLE_BINDINGS = new Set(["ON_EQUIP", "ON_USE"]);

// Search results carry every locale; the rest of the API answers in en_GB.
const inEnglish = (text: Localized) => text.en_GB;

/** "Pattern: Sunfire Silk Spellthread" teaches "Sunfire Silk Spellthread"; any other name stays as it is. */
export const taughtRecipe = (itemName: string) => itemName.replace(/^[^:]+: /, "");

type RecipeBookOptions = { expansion: string; pageSize?: number };

export const createRecipeBook = (
  client: BlizzardClient,
  { expansion, pageSize = 1000 }: RecipeBookOptions,
) => {
  const getStatic = <T>(path: string, query?: Record<string, string>) =>
    getData<T>(client, path, { namespace: "static", query });

  // Paged by ID, so the search API's cap on results per query never applies.
  const fetchCatalogue = async () => {
    const items: CatalogueItem[] = [];

    for (let fromId = 1; ;) {
      const { results } = await getStatic<SearchPage>("/search/item", {
        "item_class.id": RECIPE_ITEM_CLASS,
        orderby: "id",
        _pageSize: String(pageSize),
        id: `[${fromId},]`,
      });
      items.push(
        ...results.map(({ data }) => ({
          id: data.id,
          name: inEnglish(data.name),
          profession: inEnglish(data.item_subclass.name),
          // Recipes that stack sell on the region-wide commodity market.
          commodity: data.is_stackable,
        })),
      );

      const last = results.at(-1);
      if (!last || results.length < pageSize) return items;
      fromId = last.data.id + 1;
    }
  };
  let catalogue: Promise<CatalogueItem[]> | undefined;

  const isTradable = async (itemId: number) => {
    const { preview_item } = await getStatic<Item>(`/item/${itemId}`);
    const binding = preview_item?.binding?.type;
    return binding === undefined || TRADABLE_BINDINGS.has(binding);
  };

  const needsOf = async (character: Character): Promise<ProfessionNeeds[]> => {
    const profile = await getData<Profile>(client, professionsPath(character), {
      namespace: "profile",
    });
    const tiers = [...(profile.primaries ?? []), ...(profile.secondaries ?? [])].flatMap(
      ({ profession, tiers = [] }) =>
        tiers
          .filter(({ tier }) => tier.name.startsWith(`${expansion} `))
          .map(({ tier, known_recipes = [] }) => ({ profession, tier, known: known_recipes })),
    );

    return Promise.all(
      tiers.map(async ({ profession, tier, known }) => {
        const { categories = [] } = await getStatic<SkillTier>(
          `/profession/${profession.id}/skill-tier/${tier.id}`,
        );
        const itemsByRecipe = Map.groupBy(
          (await (catalogue ??= fetchCatalogue())).filter(
            (item) => item.profession === profession.name,
          ),
          ({ name }) => taughtRecipe(name),
        );
        const knownIds = new Set(known.map(({ id }) => id));
        const itemsOf = (recipes: readonly Ref[]) =>
          recipes.flatMap(({ name }) => itemsByRecipe.get(name) ?? []);
        const recipes = categories.flatMap(({ recipes = [] }) => recipes);
        const candidates = itemsOf(recipes.filter(({ id }) => !knownIds.has(id)));
        const tradable = await Promise.all(candidates.map(({ id }) => isTradable(id)));

        return {
          profession: profession.name,
          unlearnt: candidates
            .filter((_, index) => tradable[index])
            .map(({ id, name, commodity }) => ({ id, name, commodity })),
          learntItemIds: new Set(itemsOf(known).map(({ id }) => id)),
        };
      }),
    );
  };

  return { needsOf };
};
