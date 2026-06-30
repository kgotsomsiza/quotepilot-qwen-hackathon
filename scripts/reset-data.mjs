import { rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

// Removes the local state so an empty inbox, empty job history, and default
// business setup are recreated the next time the server starts. Safe to run any time.
const rootDir = fileURLToPath(new URL("..", import.meta.url));
const dataDir = join(rootDir, "data");

if (!existsSync(dataDir)) {
  console.log(`Nothing to reset. No local demo data found at ${dataDir}`);
} else {
  await rm(dataDir, { recursive: true, force: true });
  console.log(`Reset complete. Removed local demo data at ${dataDir}`);
  console.log("An empty inbox, empty job history, and default business setup will be recreated on next start.");
}
