import { checkTyped, type CheckOptions, type TypedVerdict } from "./answer";
import { stripPunctuation } from "./dictation";

/**
 * Обратный диктант: фраза показывается и скрывается, пользователь
 * восстанавливает её по памяти. Проверка — по словам (lib/answer),
 * с выравниванием: пропущенные и лишние слова видны в разборе.
 */

export type RecallWord =
  | { expected: string; answer: string; verdict: TypedVerdict }
  | { expected: string; answer: null; verdict: "wrong" } // слово пропущено
  | { expected: null; answer: string; verdict: "wrong" }; // лишнее слово

export type RecallResult = { verdict: TypedVerdict; words: RecallWord[] };

const ORDER: TypedVerdict[] = ["correct", "diacritic-warning", "typo", "wrong"];

function worst(a: TypedVerdict, b: TypedVerdict): TypedVerdict {
  return ORDER.indexOf(a) >= ORDER.indexOf(b) ? a : b;
}

/** Слова фразы без пунктуации. */
export function phraseWords(text: string): string[] {
  return stripPunctuation(text).split(/\s+/u).filter(Boolean);
}

/**
 * Выравнивание введённых слов с эталонными (Левенштейн по словам:
 * «совпадением» считается любой вердикт кроме wrong) и общий вердикт —
 * худший из пословных.
 */
export function checkRecall(
  answer: string,
  expected: string,
  options?: CheckOptions,
): RecallResult {
  const exp = phraseWords(expected);
  const ans = phraseWords(answer);
  const m = ans.length;
  const n = exp.length;

  const verdictOf = (a: string, e: string): TypedVerdict => checkTyped(a, e, options);

  const d: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) d[i][0] = i;
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = verdictOf(ans[i - 1], exp[j - 1]) === "wrong" ? 1 : 0;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
    }
  }

  const words: RecallWord[] = [];
  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (verdictOf(ans[i - 1], exp[j - 1]) === "wrong" ? 1 : 0)) {
      words.unshift({
        expected: exp[j - 1],
        answer: ans[i - 1],
        verdict: verdictOf(ans[i - 1], exp[j - 1]),
      });
      i--;
      j--;
    } else if (j > 0 && d[i][j] === d[i][j - 1] + 1) {
      words.unshift({ expected: exp[j - 1], answer: null, verdict: "wrong" });
      j--;
    } else {
      words.unshift({ expected: null, answer: ans[i - 1], verdict: "wrong" });
      i--;
    }
  }

  const verdict =
    words.length === 0
      ? "wrong"
      : words.reduce<TypedVerdict>((acc, w) => worst(acc, w.verdict), "correct");
  return { verdict, words };
}
