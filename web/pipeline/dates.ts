/**
 * Start year from the construction period text, e.g. "Claudius (46 CE)", "Trajan (98-117 CE)",
 * "Manius Aquilius (129-126 BCE)", "Ptolemaic (200-100 BC)". Takes the first year in the brackets.
 */
export function periodStartYear(period: string | null): number | null {
  if (!period) return null;
  const era = "(BCE|BC|CE|AD)";
  const m = period.match(new RegExp(`\\((?:c\\.\\s*)?(\\d{1,4})\\s*${era}?(?:\\s*-\\s*\\d{1,4}\\s*${era}?)?[^)]*?${era}?\\)`, "i"));
  if (m) {
    const e = m[2] ?? m[3] ?? m[4] ?? "CE";
    const y = parseInt(m[1], 10);
    return /^BC/i.test(e) ? -y : y;
  }
  // reigns named without dates
  const named: Record<string, number> = { "Julius Caesar": -49, Augustus: -27 };
  for (const [k, y] of Object.entries(named)) if (period.startsWith(k)) return y;
  return null;
}
