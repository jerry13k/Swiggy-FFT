export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/**
 * Strip common noise words/suffixes for fuzzy place matching.
 */
export function normalizePlaceName(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’`]/g, "")
    .replace(/\b(the|cafe|restaurant|restro|bar|pub|lounge|jamshedpur|jsr|bistupur|sakchi|sonari|kadma|telco)\b/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (curr[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost,
      );
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j] ?? 0;
  }
  return prev[n] ?? 0;
}

/**
 * Name similarity in [0, 1] combining normalized exact/contains checks, token Jaccard,
 * and normalized Levenshtein ratio.
 */
export function nameSimilarity(aRaw: string, bRaw: string): number {
  const aFull = aRaw.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const bFull = bRaw.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!aFull || !bFull) return 0;
  if (aFull === bFull) return 1;

  // Also compare compact form without spaces (e.g. "browntown" vs "brown town")
  const aCompact = aFull.replace(/\s+/g, "");
  const bCompact = bFull.replace(/\s+/g, "");
  if (aCompact === bCompact) return 0.98;

  const aCore = normalizePlaceName(aRaw) || aFull;
  const bCore = normalizePlaceName(bRaw) || bFull;
  const aCoreCompact = aCore.replace(/\s+/g, "");
  const bCoreCompact = bCore.replace(/\s+/g, "");

  if (aCoreCompact === bCoreCompact && aCoreCompact.length >= 3) return 0.95;

  // Token Jaccard on core tokens
  const aTokens = new Set(aCore.split(" ").filter((t) => t.length >= 2));
  const bTokens = new Set(bCore.split(" ").filter((t) => t.length >= 2));
  let intersection = 0;
  for (const t of aTokens) {
    if (bTokens.has(t)) intersection++;
  }
  const union = new Set([...aTokens, ...bTokens]).size;
  const jaccard = union > 0 ? intersection / union : 0;

  // Substring bonus when one core contains the other
  let containsScore = 0;
  if (aCoreCompact.length >= 4 && bCoreCompact.length >= 4) {
    if (bCoreCompact.includes(aCoreCompact) || aCoreCompact.includes(bCoreCompact)) {
      const ratio = Math.min(aCoreCompact.length, bCoreCompact.length) / Math.max(aCoreCompact.length, bCoreCompact.length);
      containsScore = 0.65 + 0.3 * ratio;
    }
  }

  // Levenshtein ratio on compact core strings
  const maxLen = Math.max(aCoreCompact.length, bCoreCompact.length);
  const levScore = maxLen > 0 ? 1 - levenshtein(aCoreCompact, bCoreCompact) / maxLen : 0;

  // Also check full compact Levenshtein
  const maxFullLen = Math.max(aCompact.length, bCompact.length);
  const fullLevScore = maxFullLen > 0 ? 1 - levenshtein(aCompact, bCompact) / maxFullLen : 0;

  return Math.max(
    levScore,
    fullLevScore * 0.95,
    containsScore,
    jaccard * 0.92,
  );
}
