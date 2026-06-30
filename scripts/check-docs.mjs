import { readFileSync } from "node:fs";

const files = [
  "README.md",
  "docs/architecture.md",
  "docs/user-manual.md",
  "public/index.html",
  "package.json",
];

const staleClaims = [
  "The system never sends a quote automatically",
  "SMTP sends approved replies only after human approval",
  "every quote is marked as a draft until the user approves it",
  "Human approval checkpoint before sending a quote",
  "Optional Gmail SMTP send on approval",
  "approval before customer communication",
  "Enforces human approval before the quote can be treated as ready",
  "a human must approve every quote unless guarded auto-send is enabled",
];

const requiredModeFiles = [
  "README.md",
  "docs/architecture.md",
  "docs/user-manual.md",
];

const failures = [];

for (const file of files) {
  const text = readFileSync(file, "utf8");
  for (const claim of staleClaims) {
    if (text.includes(claim)) {
      failures.push(`${file}: stale claim found: "${claim}"`);
    }
  }
}

for (const file of requiredModeFiles) {
  const text = readFileSync(file, "utf8");
  for (const mode of ["Manual", "Guarded", "Always"]) {
    if (!text.includes(mode)) {
      failures.push(`${file}: missing reply-sending mode "${mode}"`);
    }
  }
}

if (failures.length > 0) {
  console.error("Documentation check failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log("Documentation check passed.");
