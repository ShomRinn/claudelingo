import { describe, expect, it } from "vitest";
import { createTtsQueue } from "./ttsQueue";

function deferred() {
  let resolve!: (r: Response) => void;
  const promise = new Promise<Response>((r) => (resolve = r));
  return { promise, resolve };
}

const ok = (url: string) => new Response(JSON.stringify({ url }), { status: 200 });
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("очередь озвучки", () => {
  it("не больше двух запросов одновременно", async () => {
    const calls: { url: string; d: ReturnType<typeof deferred> }[] = [];
    const q = createTtsQueue((url) => {
      const d = deferred();
      calls.push({ url, d });
      return d.promise;
    }, async () => {});
    const results = ["a", "b", "c", "d"].map((t) => q.request(t));
    await tick();
    expect(calls).toHaveLength(2);
    calls[0].d.resolve(ok("A"));
    await tick();
    await tick();
    expect(calls).toHaveLength(3);
    calls[1].d.resolve(ok("B"));
    calls[2].d.resolve(ok("C"));
    await tick();
    await tick();
    calls[3].d.resolve(ok("D"));
    expect(await Promise.all(results)).toEqual(["A", "B", "C", "D"]);
  });

  it("отказ из-за лимита повторяется, 404 — нет", async () => {
    let n = 0;
    const q = createTtsQueue(async (url) => {
      n++;
      if (url.includes("busy")) return n < 3 ? new Response("", { status: 502 }) : ok("X");
      return new Response("", { status: 404 });
    }, async () => {});
    expect(await q.request("busy")).toBe("X");
    expect(n).toBe(3);
    expect(await q.request("missing")).toBeNull();
    expect(n).toBe(4);
  });

  it("сдаётся после повторов и сетевых ошибок", async () => {
    const q = createTtsQueue(async () => {
      throw new TypeError("net");
    }, async () => {});
    expect(await q.request("x")).toBeNull();
  });

  it("тот же текст не запрашивается дважды", async () => {
    let n = 0;
    const q = createTtsQueue(async () => {
      n++;
      return ok("U");
    }, async () => {});
    const [a, b] = await Promise.all([q.request("same"), q.request("same")]);
    expect([a, b, n]).toEqual(["U", "U", 1]);
  });

  it("текущее задание поднимается в начало", async () => {
    const order: string[] = [];
    const gates: ReturnType<typeof deferred>[] = [];
    const q = createTtsQueue((url) => {
      order.push(decodeURIComponent(url.split("text=")[1]));
      const d = deferred();
      gates.push(d);
      return d.promise;
    }, async () => {}, 1);
    for (const t of ["a", "b", "c", "d"]) void q.request(t);
    q.prioritize("d");
    await tick();
    gates[0].resolve(ok("A"));
    await tick();
    await tick();
    expect(order).toEqual(["a", "d"]);
  });
});
