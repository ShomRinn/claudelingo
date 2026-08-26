/**
 * Умная проверка письменного ввода (docs/mechanics.pdf).
 * Регистр и лишние пробелы — не ошибка; опечатки в пределах порога — «почти
 * верно»; потерянная диакритика — предупреждение, если не меняет слово на
 * другое реальное слово словаря.
 */

export type TypedVerdict = "correct" | "typo" | "diacritic-warning" | "wrong";

const DIACRITIC_MAP: Record<string, string> = {
  ą: "a",
  č: "c",
  ę: "e",
  ė: "e",
  į: "i",
  š: "s",
  ų: "u",
  ū: "u",
  ž: "z",
};

export function stripDiacritics(text: string): string {
  return text
    .split("")
    .map((ch) => DIACRITIC_MAP[ch] ?? DIACRITIC_MAP[ch.toLowerCase()]?.toUpperCase() ?? ch)
    .join("");
}

function normalize(text: string): string {
  return text.replace(/\s+/gu, " ").trim().toLowerCase();
}

/**
 * Damerau-Levenshtein в варианте OSA: вставка/удаление/замена/перестановка
 * соседних букв — по одной правке.
 */
export function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const d: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) d[i][0] = i;
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(
        d[i - 1][j] + 1, // удаление
        d[i][j - 1] + 1, // вставка
        d[i - 1][j - 1] + cost, // замена
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); // перестановка
      }
    }
  }
  return d[m][n];
}

/** Допустимое число правок по длине эталона (конвенция fuzziness: AUTO). */
export function typoThreshold(length: number): number {
  if (length <= 2) return 0;
  if (length <= 5) return 1;
  return 2;
}

export type CheckOptions = {
  /** словарь пользователя (леммы) — для правила «диакритика меняет слово» */
  dictionary?: string[];
};

export function checkTyped(
  answer: string,
  expected: string,
  options: CheckOptions = {},
): TypedVerdict {
  const a = normalize(answer);
  const e = normalize(expected);
  if (a.length === 0) return "wrong";
  if (a === e) return "correct";

  if (stripDiacritics(a) === stripDiacritics(e)) {
    // отличие только в диакритике: ошибка, если введённое — другое реальное слово
    const dictionary = (options.dictionary ?? []).map((w) => normalize(w));
    const isAnotherWord = dictionary.some((w) => w === a && w !== e);
    return isAnotherWord ? "wrong" : "diacritic-warning";
  }

  return damerauLevenshtein(a, e) <= typoThreshold(e.length) ? "typo" : "wrong";
}

export type DiffOp =
  | { type: "same"; char: string }
  | { type: "sub"; answer: string; expected: string }
  | { type: "missing"; expected: string }
  | { type: "extra"; answer: string };

/** Посимвольные отличия ответа от эталона — для подсветки в UI. */
export function diffLetters(answer: string, expected: string): DiffOp[] {
  const a = normalize(answer);
  const e = normalize(expected);
  const m = a.length;
  const n = e.length;
  const d: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) d[i][0] = i;
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === e[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
    }
  }
  const ops: DiffOp[] = [];
  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] && a[i - 1] === e[j - 1]) {
      ops.unshift({ type: "same", char: a[i - 1] });
      i--;
      j--;
    } else if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + 1) {
      ops.unshift({ type: "sub", answer: a[i - 1], expected: e[j - 1] });
      i--;
      j--;
    } else if (j > 0 && d[i][j] === d[i][j - 1] + 1) {
      ops.unshift({ type: "missing", expected: e[j - 1] });
      j--;
    } else {
      ops.unshift({ type: "extra", answer: a[i - 1] });
      i--;
    }
  }
  return ops;
}
