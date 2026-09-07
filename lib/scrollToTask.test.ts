import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { scrollToTask } from "./scrollToTask";

/**
 * Переход к следующему заданию должен показывать его начало: иначе на
 * телефоне экран остаётся у кнопки и переход выглядит как «ничего не
 * произошло» (реальная жалоба: «нажал дальше — не работает»).
 */

const scrollTo = vi.fn();

beforeEach(() => {
  scrollTo.mockClear();
  vi.stubGlobal("window", {
    scrollY: 250,
    scrollTo,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("scrollToTask", () => {
  it("без элемента поднимает страницу к началу", () => {
    scrollToTask(null);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "auto" });
  });

  it("с элементом встаёт на его верх с небольшим отступом", () => {
    const el = { getBoundingClientRect: () => ({ top: -100 }) } as HTMLElement;
    scrollToTask(el);
    // элемент выше видимой области: 250 + (-100) - 12
    expect(scrollTo).toHaveBeenCalledWith({ top: 138, behavior: "auto" });
  });

  it("не дёргает страницу, если начало задания уже перед глазами", () => {
    const el = { getBoundingClientRect: () => ({ top: 12 }) } as HTMLElement;
    scrollToTask(el);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("не уводит выше начала страницы", () => {
    const el = { getBoundingClientRect: () => ({ top: -400 }) } as HTMLElement;
    scrollToTask(el);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "auto" });
  });
});
