import { describe, expect, it } from "vitest";
import { pronunciationOk } from "./speech";

describe("pronunciationOk (шаг 56): мягкий порог", () => {
  it("точное слово и слово внутри фразы — зачёт", () => {
    expect(pronunciationOk("kavinė", "kavinė")).toBe(true);
    expect(pronunciationOk("Na, kavinė taip", "kavinė")).toBe(true);
  });

  it("потерянная диакритика и лёгкая опечатка распознавания — зачёт", () => {
    expect(pronunciationOk("kavine", "kavinė")).toBe(true);
    expect(pronunciationOk("kavinie", "kavinė")).toBe(true);
  });

  it("другое слово — не зачёт; пары «a / b» — по первой части", () => {
    expect(pronunciationOk("namas", "kavinė")).toBe(false);
    expect(pronunciationOk("", "kavinė")).toBe(false);
    expect(pronunciationOk("lietuvis", "lietuvis / lietuvė")).toBe(true);
  });
});
