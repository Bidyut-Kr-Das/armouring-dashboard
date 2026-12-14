/** Normalise an identifier for matching: upper-case, strip spaces, slashes, dots, dashes, underscores. */
export function normKey(s: string | undefined | null): string {
  if (!s) return '';
  return String(s).toUpperCase().replace(/[\s/\\._\-,]+/g, '');
}

export function eqKey(a?: string | null, b?: string | null): boolean {
  const x = normKey(a);
  const y = normKey(b);
  return x !== '' && x === y;
}

/** Loose customer-name similarity: share of significant words in common (0..1). */
export function nameSimilarity(a?: string, b?: string): number {
  const stop = new Set(['LIMITED', 'LTD', 'PRIVATE', 'PVT', 'CO', 'COMPANY', 'CORPORATION', 'CORP', 'THE', 'OF', 'AND', '&']);
  const words = (s?: string) =>
    (s ?? '')
      .toUpperCase()
      .replace(/[^A-Z0-9 ]+/g, ' ')
      .split(/\s+/)
      .filter((w) => w && !stop.has(w));
  const wa = words(a);
  const wb = new Set(words(b));
  if (!wa.length || !wb.size) return 0;
  const common = wa.filter((w) => wb.has(w)).length;
  return common / Math.max(wa.length, wb.size);
}

export function orderKeyOf(o: { contractVrNo: string; itemCode?: string }): string {
  return `${o.contractVrNo}|${o.itemCode ?? ''}`;
}
