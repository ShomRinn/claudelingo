import { describe, expect, it } from "vitest";
import { chooseTransport } from "./llm";

describe("chooseTransport", () => {
  it("выбирает SDK при наличии OAuth-токена", () => {
    expect(chooseTransport({ oauthToken: "sk-ant-oat01-x" })).toBe("sdk");
  });

  it("OAuth-токен побеждает даже при заданном API-ключе", () => {
    expect(
      chooseTransport({ oauthToken: "sk-ant-oat01-x", apiKey: "sk-ant-api-y" }),
    ).toBe("sdk");
  });

  it("падает на API-ключ, когда токена нет", () => {
    expect(chooseTransport({ apiKey: "sk-ant-api-y" })).toBe("api");
  });

  it("бросает ошибку без обоих", () => {
    expect(() => chooseTransport({})).toThrow(/CLAUDE_CODE_OAUTH_TOKEN/);
  });

  it("пустые строки не считаются заданными", () => {
    expect(() => chooseTransport({ oauthToken: "", apiKey: "" })).toThrow();
  });
});
