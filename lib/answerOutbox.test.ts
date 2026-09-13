import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  backoffMs,
  classify,
  enqueueAnswer,
  flushOutbox,
  OUTBOX_KEY,
  OUTBOX_MAX_AGE_MS,
  readOutbox,
  type OutboxEntry,
} from "./answerOutbox";

/**
 * Очередь ответов: экран не ждёт сеть, сбой не теряет ответ, повтор не
 * засчитывает его дважды (clientId уходит с каждым повтором один и тот же).
 */

let store: Map<string, string>;

beforeEach(() => {
  store = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function seed(entries: Partial<OutboxEntry>[]) {
  const now = Date.now();
  store.set(
    OUTBOX_KEY,
    JSON.stringify(
      entries.map((e, i) => ({
        id: `id-${i}`,
        url: "/api/review",
        body: { wordId: i, clientId: `id-${i}` },
        tries: 0,
        nextAt: now,
        createdAt: now,
        ...e,
      })),
    ),
  );
}

const ok = (status = 200) => Promise.resolve({ status } as Response);

describe("что делать с ответом сервера", () => {
  it("успех — убрать, битый запрос — выкинуть, сеть и сбой сервера — повторить", () => {
    expect(classify(200)).toBe("done");
    expect(classify(204)).toBe("done");
    expect(classify(400)).toBe("drop");
    expect(classify(404)).toBe("drop");
    expect(classify(408)).toBe("retry");
    expect(classify(429)).toBe("retry");
    expect(classify(500)).toBe("retry");
    expect(classify(502)).toBe("retry");
    expect(classify(null)).toBe("retry"); // сеть упала — не знаем, дошло ли
  });

  it("паузы между повторами растут, но не больше минуты", () => {
    expect(backoffMs(1)).toBe(1000);
    expect(backoffMs(2)).toBe(2000);
    expect(backoffMs(3)).toBe(4000);
    expect(backoffMs(20)).toBe(60_000);
  });
});

describe("доставка очереди", () => {
  it("доставленный ответ уходит из очереди, clientId летит на сервер", async () => {
    seed([{}]);
    const fetchImpl = vi.fn(() => ok());
    await flushOutbox(fetchImpl as unknown as typeof fetch);
    expect(readOutbox()).toHaveLength(0);
    const sent = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(sent.clientId).toBe("id-0");
  });

  it("сеть упала — ответ остаётся и ждёт повтора, следующий не обгоняет", async () => {
    seed([{}, {}]);
    const fetchImpl = vi.fn(() => Promise.reject(new Error("offline")));
    await flushOutbox(fetchImpl as unknown as typeof fetch);
    const left = readOutbox();
    expect(left).toHaveLength(2); // ничего не потеряно
    expect(left[0].tries).toBe(1);
    expect(left[0].nextAt).toBeGreaterThan(Date.now());
    expect(fetchImpl).toHaveBeenCalledTimes(1); // порядок: второй ждёт первого
  });

  it("битый запрос выкидывается, очередь идёт дальше", async () => {
    seed([{}, {}]);
    const fetchImpl = vi.fn().mockReturnValueOnce(ok(400)).mockReturnValueOnce(ok(200));
    await flushOutbox(fetchImpl as unknown as typeof fetch);
    expect(readOutbox()).toHaveLength(0);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("ответ с неистёкшей паузой не отправляется раньше времени", async () => {
    seed([{ nextAt: Date.now() + 30_000, tries: 3 }]);
    const fetchImpl = vi.fn(() => ok());
    await flushOutbox(fetchImpl as unknown as typeof fetch);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(readOutbox()).toHaveLength(1);
  });

  it("ответ старше недели не досылается", async () => {
    seed([{ createdAt: Date.now() - OUTBOX_MAX_AGE_MS - 1000 }]);
    const fetchImpl = vi.fn(() => ok());
    await flushOutbox(fetchImpl as unknown as typeof fetch);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(readOutbox()).toHaveLength(0);
  });

  it("два одновременных прохода не отправляют ответ дважды", async () => {
    seed([{}]);
    let release: (v: Response) => void = () => {};
    const fetchImpl = vi.fn(() => new Promise<Response>((r) => (release = r)));
    const a = flushOutbox(fetchImpl as unknown as typeof fetch);
    const b = flushOutbox(fetchImpl as unknown as typeof fetch);
    release({ status: 200 } as Response);
    await Promise.all([a, b]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("постановка в очередь", () => {
  it("ответ получает clientId и сохраняется до отправки", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {}))); // сеть висит
    const id = enqueueAnswer("/api/review", { wordId: 7, rating: "good" });
    const [entry] = readOutbox();
    expect(entry.body).toMatchObject({ wordId: 7, rating: "good", clientId: id });
    expect(id.length).toBeGreaterThan(8);
  });
});
