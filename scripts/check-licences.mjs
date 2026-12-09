// Fails when a production dependency of any workspace has a licence outside the allow-list.
// Run after `pnpm install`: node scripts/check-licences.mjs
import { execSync } from "node:child_process";

// Licence strings exactly as packages declare them. Add one only after reviewing it.
const ALLOWED = new Set([
  "0BSD",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "BlueOak-1.0.0",
  "CC-BY-4.0",
  "CC0-1.0",
  "ISC",
  "LGPL-3.0-or-later",
  "MIT",
  "MIT-0",
  "MPL-2.0",
  "PSF-2.0",
  "Python-2.0",
  "Unlicense",
  "(MIT AND Zlib)",
  "(MIT OR CC0-1.0)",
  // Dual-licensed: we take the permissive option.
  "(BSD-3-Clause OR GPL-2.0)",
  "(MIT OR Apache-2.0)",
]);

const output = execSync("pnpm -r licenses list --prod --json", {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});
const byLicence = Object.entries(JSON.parse(output));
const total = byLicence.reduce((sum, [, packages]) => sum + packages.length, 0);

// An empty listing means the check is looking in the wrong place, not that all is well.
if (total === 0) {
  console.error("Licence check found no production dependencies. Run `pnpm install` first.");
  process.exit(1);
}

const rejected = byLicence.filter(([licence]) => !ALLOWED.has(licence));
for (const [licence, packages] of rejected) {
  for (const { name, versions } of packages) {
    console.error(`Not allowed: ${name}@${versions.join(", ")} (${licence})`);
  }
}

console.log(`Checked ${total} production packages under ${byLicence.length} licences.`);
process.exitCode = rejected.length > 0 ? 1 : 0;
