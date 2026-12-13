// Models a pilot calls that pi-ai 1.3.0's catalogue does not list (card PC2
// fix pass): today the pilots' judge, openrouter/openai/gpt-6.1-terra, the
// lead's answer of 2026-12-01. Each is resolved as a copy of a catalogue
// model of the same provider and API (its template), with its own id, name,
// price, limits and thinking levels from custom-models.json, so pi-ai sends
// it exactly as it sends the template, on the seeded openai-completions API,
// and the runner's ledger meters it at its list price. A catalogue entry of
// the same id wins, so a pi-ai upgrade that lists the model takes over; since
// card PC11 an entry marked replacesCataloguePrice instead replaces a listed
// model's price alone (Gemma 4 31B, which the catalogue prices with no cache
// read), and the pilots' M1 and judge are custom entries too.
import { readFileSync } from "node:fs";
import type { Api, Model } from "@earendil-works/pi-ai";
import type { LiveModels } from "../answers.ts";

export interface CustomModel {
  provider: string;
  id: string;
  /** A catalogue model of the same provider whose API and request shape it shares. */
  template: string;
  name: string;
  /** The endpoint list its price and limits are read from. */
  listing: string;
  /** The model list its thinking levels are read from. */
  thinkingLevelsListing: string;
  /** Why off maps where it does: the effort a call with thinking off sends. */
  offWhy: string;
  /**
   * Card PC11: the catalogue lists the model, but at a price its ledger cannot convert (Gemma 4
   * 31B, no cache-read price); the entry replaces the catalogue entry's price alone, the rest of
   * the catalogue's model kept.
   */
  replacesCataloguePrice?: boolean;
  cost: Model<Api>["cost"];
  contextWindow: number;
  maxTokens: number;
  thinkingLevelMap: Record<string, string | null>;
}

export const CUSTOM_MODELS: readonly CustomModel[] = (
  JSON.parse(readFileSync(new URL("./custom-models.json", import.meta.url), "utf8")) as {
    models: CustomModel[];
  }
).models;

/** `live` with each custom model resolvable by `getModel` where the catalogue lists none. */
export function withCustomModels(
  live: LiveModels,
  custom: readonly CustomModel[] = CUSTOM_MODELS,
): LiveModels {
  return {
    getModel(provider, id) {
      const listed = live.getModel(provider, id);
      const entry = custom.find((m) => m.provider === provider && m.id === id);
      if (listed !== undefined) {
        return entry?.replacesCataloguePrice === true
          ? ({ ...listed, cost: entry.cost } as Model<Api>)
          : listed;
      }
      if (entry === undefined) return undefined;
      const template = live.getModel(entry.provider, entry.template);
      if (template === undefined) return undefined;
      return {
        ...template,
        id: entry.id,
        name: entry.name,
        cost: entry.cost,
        contextWindow: entry.contextWindow,
        maxTokens: entry.maxTokens,
        thinkingLevelMap: entry.thinkingLevelMap,
      } as Model<Api>;
    },
    completeSimple: (model, context, options) => live.completeSimple(model, context, options),
  };
}
