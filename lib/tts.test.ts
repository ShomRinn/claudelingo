import { describe, expect, it } from "vitest";
import { TtsError, audioPath, isRetryableStatus, speakableText, withTtsRetries } from "./tts";

describe("speakableText", () => {
  it("пары через «/» озвучиваются через запятую-паузу", () => {
    expect(speakableText("lietuvis / lietuvė")).toBe("lietuvis, lietuvė");
    expect(speakableText("namas")).toBe("namas");
  });
});

describe("audioPath", () => {
  it("детерминированный sha256-путь с префиксом", () => {
    const p = audioPath("words", "labas");
    expect(p).toMatch(/^words\/[0-9a-f]{64}\.mp3$/);
    expect(audioPath("words", "labas")).toBe(p);
    expect(audioPath("phrases", "labas")).not.toBe(p);
  });
});

describe("isRetryableStatus", () => {
  it("429 и 5xx — временные, 4xx — нет", () => {
    expect(isRetryableStatus(429)).toBe(true);
    expect(isRetryableStatus(500)).toBe(true);
    expect(isRetryableStatus(503)).toBe(true);
    expect(isRetryableStatus(400)).toBe(false);
    expect(isRetryableStatus(401)).toBe(false);
    expect(isRetryableStatus(404)).toBe(false);
  });
});

describe("withTtsRetries", () => {
  const collect = () => {
    const pauses: number[] = [];
    return { pauses, sleepFn: (ms: number) => (pauses.push(ms), Promise.resolve()) };
  };

  it("замоканный 429: ретраи с экспоненциальными паузами, потом успех", async () => {
    const { pauses, sleepFn } = collect();
    let calls = 0;
    const result = await withTtsRetries(
      async () => {
        calls++;
        if (calls <= 2) throw new TtsError("ElevenLabs недоступен (429: rate limit)", true);
        return "ok";
      },
      { retries: 3, baseMs: 100, sleepFn },
    );
    expect(result).toBe("ok");
    expect(calls).toBe(3);
    expect(pauses).toEqual([100, 200]);
  });

  it("после исчерпания попыток бросает последнюю ошибку", async () => {
    const { pauses, sleepFn } = collect();
    let calls = 0;
    await expect(
      withTtsRetries(
        async () => {
          calls++;
          throw new TtsError("ElevenLabs недоступен (503)", true);
        },
        { retries: 3, baseMs: 10, sleepFn },
      ),
    ).rejects.toThrow("503");
    expect(calls).toBe(4); // исходный + 3 повтора
    expect(pauses).toEqual([10, 20, 40]);
  });

  it("постоянная ошибка (401) не ретраится", async () => {
    const { pauses, sleepFn } = collect();
    let calls = 0;
    await expect(
      withTtsRetries(
        async () => {
          calls++;
          throw new TtsError("ElevenLabs недоступен (401)", false);
        },
        { retries: 3, baseMs: 10, sleepFn },
      ),
    ).rejects.toThrow("401");
    expect(calls).toBe(1);
    expect(pauses).toEqual([]);
  });

  it("retries=0 (интерактивный режим): один запрос, без пауз", async () => {
    const { pauses, sleepFn } = collect();
    let calls = 0;
    await expect(
      withTtsRetries(
        async () => {
          calls++;
          throw new TtsError("ElevenLabs недоступен (429)", true);
        },
        { retries: 0, baseMs: 10, sleepFn },
      ),
    ).rejects.toThrow("429");
    expect(calls).toBe(1);
    expect(pauses).toEqual([]);
  });

  it("не-TtsError пробрасывается сразу", async () => {
    const { pauses, sleepFn } = collect();
    await expect(
      withTtsRetries(
        async () => {
          throw new Error("bug");
        },
        { retries: 3, baseMs: 10, sleepFn },
      ),
    ).rejects.toThrow("bug");
    expect(pauses).toEqual([]);
  });
});
