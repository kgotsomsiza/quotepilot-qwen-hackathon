import { readFileSync } from "node:fs";

const app = readFileSync("public/app.js", "utf8");
const failures = [];

const addScheduleMatch = app.match(/function addClockScheduleCard\(\) \{[\s\S]*?\n\}/);
const addScheduleBlock = addScheduleMatch?.[0] || "";

if (!addScheduleBlock.includes('normalizeClockSub({ holidayCountry: "" })')) {
  failures.push("public/app.js: addClockScheduleCard must create new cards with an explicit blank holidayCountry.");
}

if (addScheduleBlock.includes("previousCountry")) {
  failures.push("public/app.js: addClockScheduleCard must not inherit the previous schedule's public-holiday country.");
}

const extraFieldsMatch = app.match(/function clockSubExtraFields\(src = \{\}, fallbackHolidayCountry = ""\) \{[\s\S]*?\n\}/);
const extraFieldsBlock = extraFieldsMatch?.[0] || "";

if (!extraFieldsBlock) {
  failures.push("public/app.js: missing clockSubExtraFields(src, fallbackHolidayCountry) guard target.");
} else if (extraFieldsBlock.includes(": holidayCountry)")) {
  failures.push("public/app.js: clockSubExtraFields must not fall back to the global holidayCountry variable.");
}

if (failures.length > 0) {
  console.error("Product guard check failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log("Product guard check passed.");
