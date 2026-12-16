import snapshot from "@/data/inventory.json";
import { fetchInventory, type Inventory } from "./parking";
let cached: Inventory = snapshot as unknown as Inventory;
let pending: Promise<Inventory> | null = null;
let attemptedAt = 0;
export async function inventory() {
  let fallback = false;
  if (
    Date.now() - Date.parse(cached.fetchedAt) > 6 * 3600000 &&
    Date.now() - attemptedAt > 60000
  ) {
    if (!pending) {
      attemptedAt = Date.now();
      pending = fetchInventory()
        .then((value) => {
          cached = value;
          return value;
        })
        .finally(() => {
          pending = null;
        });
    }
    try {
      await pending;
    } catch {
      fallback = true;
    }
  }
  return {
    ...cached,
    delivery: fallback
      ? "saved copy · live refresh failed"
      : Date.now() - Date.parse(cached.fetchedAt) > 6 * 3600000
        ? "saved copy"
        : "recent official snapshot",
  };
}
