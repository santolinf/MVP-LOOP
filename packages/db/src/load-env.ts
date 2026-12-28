import { existsSync } from "node:fs";
import { resolve } from "node:path";

// For scripts run by hand, such as the seed: the API loads .env itself. Variables already set are not overwritten.
const envPath = resolve(import.meta.dirname, "../../../.env");
if (existsSync(envPath)) process.loadEnvFile(envPath);
