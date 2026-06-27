import { strict as assert } from "node:assert";
import { periodStartYear } from "./dates.ts";

const cases: [string, number | null][] = [
  ["Claudius (46 CE)", 46],
  ["Manius Aquilius (129-126 BCE)", -129],
  ["Ptolemaic (200-100 BC)", -200],
  ["Julio-Claudian (1 CE-50 CE)", 1],
  ["Drusus-Claudius (15 BCE-46 CE)", -15],
  ["Septimius Severus or Severus Alexander (193-211/222-235 CE)", 193],
  ["Trajan (98-117 CE)", 98],
  ["Augustus", -27],
  ["Nabatean", null],
];
for (const [s, want] of cases) assert.equal(periodStartYear(s), want, s);
console.log(`[OK] periodStartYear: ${cases.length} cases`);
