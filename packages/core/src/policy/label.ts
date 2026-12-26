// A label stays with its item (card GV62; ADR 0073, decision 1): pure, like
// the other evaluators. A label is a level and a category (card GV9's two
// fields). A new version of an item keeps each of the two it does not state.
import { itemVersion, type MemoryItem } from "../schema.ts";

/** `item` with the level and category it does not state taken from `before`, at the schema version that holds them; `item` itself when it lacks neither. */
export function keptLabel(before: MemoryItem, item: MemoryItem): MemoryItem {
  const sensitivity = item.sensitivity ?? before.sensitivity;
  const category = item.category ?? before.category;
  if (sensitivity === item.sensitivity && category === item.category) return item;
  const out = {
    ...item,
    ...(sensitivity === undefined ? {} : { sensitivity }),
    ...(category === undefined ? {} : { category }),
  } as MemoryItem;
  out.schema_version = Math.max(
    item.schema_version,
    itemVersion(out),
  ) as MemoryItem["schema_version"];
  return out;
}
