import { GRADUATION_MODES, SHOWS_PER_NEW_WORD, buildGraduatedQueue } from "../session";
import { isLearned, type LearnableWord } from "../learned";

/**
 * Общий движок тренажёров вне словаря (числа, вопросы, глаголы).
 *
 * Единица учёбы — строковый ключ со счётчиками выученности (как у слова).
 * Единицы разбиты на ступени: следующая открывается, когда текущая
 * выучена на 80%. Новая единица сначала показывается (знакомство), потом
 * проверяется разными способами; одновременно учится ограниченное число
 * единиц, новые входят по мере выучивания; выученные изредка возвращаются.
 */

export type SkillItem = { id: number; key: string; stage: number };
export type SkillStage = { index: number; title: string };
export type ProgressMap = Map<string, LearnableWord>;

export type SkillShow<I extends SkillItem = SkillItem> = {
  /** уникальный id показа в очереди */
  uid: number;
  item: I;
  mode: string;
  /** параметр задания: число, id слова-примера и т.п. */
  value: number;
};

/** Доля выученного, с которой открывается следующая ступень. */
export const STAGE_UNLOCK_SHARE = 0.8;
/** Сколько выученных единиц подмешиваем в занятие для повторения. */
export const SKILL_REVISION = 2;
/** Короче занятие не бывает: не хватает своих заданий — добираем повторением. */
export const MIN_SESSION_SHOWS = 10;
/** Через сколько заданий возвращается единица после ошибки. */
export const RETRY_GAP = 3;

export function answeredCount(progress: ProgressMap, item: SkillItem): number {
  return progress.get(item.key)?.answers_total ?? 0;
}

export function isItemLearned(progress: ProgressMap, item: SkillItem): boolean {
  const c = progress.get(item.key);
  return c ? isLearned(c) : false;
}

export type StageSummary = SkillStage & {
  total: number;
  learned: number;
  inWork: number;
  unlocked: boolean;
};

export function summarizeStages(
  stages: SkillStage[],
  items: SkillItem[],
  progress: ProgressMap,
): StageSummary[] {
  let previousOpen = true;
  return stages.map((stage) => {
    const own = items.filter((i) => i.stage === stage.index);
    const learned = own.filter((i) => isItemLearned(progress, i)).length;
    const inWork = own.filter((i) => answeredCount(progress, i) > 0 && !isItemLearned(progress, i)).length;
    const unlocked = previousOpen;
    // пустая ступень (нет материала) не держит следующие
    previousOpen = unlocked && learned >= Math.ceil(own.length * STAGE_UNLOCK_SHARE);
    return { ...stage, total: own.length, learned, inWork, unlocked };
  });
}

export function shuffle<T>(list: T[], rng: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export type PlanOptions<I extends SkillItem> = {
  items: I[];
  stages: SkillStage[];
  progress: ProgressMap;
  rng?: () => number;
  /** сколько единиц учим одновременно */
  limit: number;
  /** способы проверки выученного и того, что в работе, — по кругу */
  reviewModes: string[];
  /** способ показа новой единицы на каждом шаге знакомства */
  freshMode?: (stage: (typeof GRADUATION_MODES)[number], item: I) => string;
  /** параметр задания (конкретное число, слово-пример) */
  pickValue: (item: I, rng: () => number) => number;
};

/**
 * Занятие: единицы в работе (по два показа), новые — до лимита
 * одновременно изучаемых (серия «знакомство → выбор → ввод → …») и пара
 * выученных для повторения.
 */
export function planSkillSession<I extends SkillItem>(opts: PlanOptions<I>): SkillShow<I>[] {
  const { items, stages, progress, limit, reviewModes, pickValue } = opts;
  const rng = opts.rng ?? Math.random;
  const open = new Set(
    summarizeStages(stages, items, progress)
      .filter((s) => s.unlocked)
      .map((s) => s.index),
  );
  const inWork = items.filter((i) => answeredCount(progress, i) > 0 && !isItemLearned(progress, i));
  const fresh = items
    .filter((i) => open.has(i.stage) && answeredCount(progress, i) === 0)
    .slice(0, Math.max(0, limit - inWork.length));
  const learnedItems = items.filter((i) => isItemLearned(progress, i));
  // показов одной единицы не больше половины занятия — иначе их не развести
  // (одна новая единица — это 4 показа); добираем выученными
  const heaviest = fresh.length > 0 ? SHOWS_PER_NEW_WORD : inWork.length > 0 ? 2 : 0;
  const ownShows = fresh.length * SHOWS_PER_NEW_WORD + inWork.length * 2;
  const revisionCount = Math.min(
    learnedItems.length,
    inWork.length + fresh.length === 0
      ? 8
      : Math.max(SKILL_REVISION, 2 * heaviest - 1 - ownShows, MIN_SESSION_SHOWS - ownShows),
  );
  const revision = shuffle(learnedItems, rng).slice(0, revisionCount);

  // единицы в работе показываем дважды: одного показа за занятие мало,
  // чтобы серия верных ответов росла
  const reviews = shuffle([...inWork, ...inWork, ...revision], rng);
  let uid = 0;
  const wrap = (item: I) => ({ id: ++uid, item });
  const queue = buildGraduatedQueue(reviews.map(wrap), fresh.map(wrap), undefined, limit);
  const shows = queue.map((show, i): SkillShow<I> => {
    const item = show.word.item;
    // второй показ той же единицы в занятии — другим способом
    const mode =
      show.mode !== null
        ? (opts.freshMode?.(show.mode, item) ?? show.mode)
        : reviewModes[(answeredCount(progress, item) + item.id + i) % reviewModes.length];
    return { uid: i + 1, item, mode, value: pickValue(item, rng) };
  });
  return spreadOut(shows);
}

/**
 * Одна и та же единица два раза подряд — не повторение, а копирование:
 * второй показ переносится на ближайшее место, где соседи другие (но не
 * раньше первого показа этой единицы — знакомство идёт первым).
 */
export function spreadOut<S extends SkillShow>(shows: S[]): S[] {
  const out = [...shows];
  for (let i = 1; i < out.length; i++) {
    if (out[i].item.key !== out[i - 1].item.key) continue;
    const [moving] = out.splice(i, 1);
    const key = moving.item.key;
    const first = out.findIndex((s) => s.item.key === key);
    const fits = (p: number) =>
      p > first && out[p - 1]?.item.key !== key && out[p]?.item.key !== key;
    const candidates: number[] = [];
    for (let p = i + 1; p <= out.length; p++) candidates.push(p);
    for (let p = i - 1; p >= 1; p--) candidates.push(p);
    const at = candidates.find(fits);
    if (at !== undefined) {
      out.splice(at, 0, moving);
      continue;
    }
    // ставить некуда (пара в самом конце) — втягиваем между ними другую
    // единицу из начала занятия, не ломая порядок её собственных показов
    let pulled = false;
    for (let k = i - 2; k >= 0 && !pulled; k--) {
      const cand = out[k];
      if (cand.item.key === key) continue;
      if (out.slice(k + 1, i).some((x) => x.item.key === cand.item.key)) continue;
      if (k > 0 && out[k - 1].item.key === out[k + 1]?.item.key) continue;
      out.splice(k, 1);
      out.splice(i - 1, 0, cand, moving);
      pulled = true;
    }
    if (!pulled) out.splice(i, 0, moving);
  }
  return out;
}

export type RetryModes = {
  /** каким способом вернуть единицу после ошибки */
  retryMode: (mode: string) => string;
  /** способы проверки для прослойки из других единиц */
  fillerModes: string[];
};

/**
 * Ошибка — единица вернётся чуть позже и будет засчитана уже там. Если её
 * повтор и так впереди, второй не добавляем (иначе в конце занятия они
 * копятся и идут подряд); вплотную к той же единице не ставим. Если
 * впереди почти ничего не осталось, перед повтором встают другие единицы
 * этого занятия: сразу после показа правильного ответа — это списывание.
 */
export function withRetry<S extends SkillShow>(
  queue: S[],
  index: number,
  show: S,
  modes: RetryModes,
): S[] {
  const ahead = queue.slice(index + 1);
  if (ahead.some((s) => s.item.key === show.item.key)) return queue;
  let uid = Math.max(...queue.map((s) => s.uid));
  const retry: S = { ...show, uid: ++uid, mode: modes.retryMode(show.mode) };
  if (ahead.length < RETRY_GAP) {
    const others: S[] = [];
    for (let i = index - 1; i >= 0 && others.length < RETRY_GAP - ahead.length; i--) {
      const s = queue[i];
      if (s.item.key === show.item.key || others.some((o) => o.item.key === s.item.key)) continue;
      if (ahead.some((a) => a.item.key === s.item.key)) continue;
      others.push({
        ...s,
        uid: ++uid,
        mode: modes.fillerModes[others.length % modes.fillerModes.length],
      });
    }
    return [...queue, ...others, retry];
  }
  let at = index + 1 + RETRY_GAP;
  const sameAt = (i: number) => queue[i]?.item.key === show.item.key;
  while (at < queue.length && (sameAt(at - 1) || sameAt(at))) at++;
  return [...queue.slice(0, at), retry, ...queue.slice(at)];
}
