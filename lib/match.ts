/**
 * Match — подбор пар (шаг 54): разогрев 5×2, соединить литовские слова
 * с переводами на скорость. Ошибки мягкие, в FSRS не пишутся.
 */

export const MATCH_PAIRS = 5;

export type MatchPair = { id: number; lt: string; ru: string };

export type MatchTile = {
  key: string;
  pairId: number;
  side: "lt" | "ru";
  text: string;
};

function shuffle<T>(list: T[], rng: () => number): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** 5 случайных пар из словаря (дедуп по лемме). */
export function pickMatchPairs(
  words: { id: number; lemma: string; ru: string }[],
  rng: () => number = Math.random,
): MatchPair[] {
  const seen = new Set<string>();
  const unique = words.filter((w) => {
    const key = w.lemma.trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return shuffle(unique, rng)
    .slice(0, MATCH_PAIRS)
    .map((w) => ({ id: w.id, lt: w.lemma, ru: w.ru }));
}

/** Плитки матрицы 5×2: колонки перемешаны независимо. */
export function buildMatchTiles(
  pairs: MatchPair[],
  rng: () => number = Math.random,
): { lt: MatchTile[]; ru: MatchTile[] } {
  return {
    lt: shuffle(
      pairs.map((p) => ({ key: `lt-${p.id}`, pairId: p.id, side: "lt" as const, text: p.lt })),
      rng,
    ),
    ru: shuffle(
      pairs.map((p) => ({ key: `ru-${p.id}`, pairId: p.id, side: "ru" as const, text: p.ru })),
      rng,
    ),
  };
}
