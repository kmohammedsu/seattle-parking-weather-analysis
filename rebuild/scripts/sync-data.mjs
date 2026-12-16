import { writeFile, rename, mkdir } from "node:fs/promises";
import { fetchInventory } from "../lib/parking.ts";
const inventory = await fetchInventory();
await mkdir(new URL("../data/", import.meta.url), { recursive: true });
const target = new URL("../data/inventory.json", import.meta.url),
  temp = new URL("../data/inventory.tmp", import.meta.url);
await writeFile(temp, JSON.stringify(inventory));
await rename(temp, target);
console.log(
  JSON.stringify({
    blocks: inventory.blocks.length,
    fetchedAt: inventory.fetchedAt,
    editedAt: inventory.editedAt,
  }),
);
