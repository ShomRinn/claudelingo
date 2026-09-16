/**
 * Очередь запросов озвучки фраз (/api/tts?text=). У ElevenLabs лимит —
 * 3 одновременных генерации; занятие, которое разом просит звук для всех
 * заданий, получало отказы, и часть заданий оставалась без звука.
 * Поэтому не больше CONCURRENCY запросов одновременно, отказ повторяется,
 * а текущее задание можно поднять в начало очереди.
 */

export const TTS_CONCURRENCY = 2;
const RETRIES = 2;
const RETRY_DELAY_MS = 1500;

type Job = {
  text: string;
  resolve: (url: string | null) => void;
};

export type TtsFetch = (url: string) => Promise<Response>;

export function createTtsQueue(
  fetchImpl: TtsFetch = (url) => fetch(url),
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  concurrency = TTS_CONCURRENCY,
) {
  const waiting: Job[] = [];
  const known = new Map<string, Promise<string | null>>();
  let active = 0;

  async function load(text: string): Promise<string | null> {
    for (let attempt = 0; attempt <= RETRIES; attempt++) {
      try {
        const res = await fetchImpl(`/api/tts?text=${encodeURIComponent(text)}`);
        if (res.ok) return ((await res.json()) as { url?: string }).url ?? null;
        // 4xx кроме 429 — повтор не поможет
        if (res.status < 500 && res.status !== 429) return null;
      } catch {
        // сеть — пробуем ещё
      }
      if (attempt < RETRIES) await sleep(RETRY_DELAY_MS * (attempt + 1));
    }
    return null;
  }

  function pump() {
    while (active < concurrency && waiting.length > 0) {
      const job = waiting.shift()!;
      active++;
      void load(job.text)
        .then(job.resolve)
        .finally(() => {
          active--;
          pump();
        });
    }
  }

  return {
    /** url озвучки (null — не получилась); повторный запрос того же текста не дублируется */
    request(text: string): Promise<string | null> {
      const existing = known.get(text);
      if (existing) return existing;
      const promise = new Promise<string | null>((resolve) => {
        waiting.push({ text, resolve });
      });
      known.set(text, promise);
      pump();
      return promise;
    },
    /** поднять текст в начало очереди (текущее задание) */
    prioritize(text: string) {
      const i = waiting.findIndex((j) => j.text === text);
      if (i > 0) waiting.unshift(...waiting.splice(i, 1));
    },
    pending: () => waiting.length,
    active: () => active,
  };
}

export const ttsQueue = createTtsQueue();
