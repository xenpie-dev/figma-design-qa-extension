import { describe, expect, it } from "vitest";
import { unwrapPageResponse } from "./pageResponse";

describe("unwrapPageResponse", () => {
  it("throws the page script's error", () => {
    expect(() =>
      unwrapPageResponse({ ok: false, error: "Overlay payload is incomplete." })
    ).toThrow("Overlay payload is incomplete.");
  });

  it("throws a readable error when the page script gives no reason", () => {
    expect(() => unwrapPageResponse({ ok: false })).toThrow("The page could not run that command.");
  });

  it("returns successful responses unchanged", () => {
    const pageInfo = { url: "https://example.test", title: "Example" };

    expect(unwrapPageResponse(pageInfo)).toBe(pageInfo);
    expect(unwrapPageResponse({ ok: true })).toEqual({ ok: true });
  });
});
