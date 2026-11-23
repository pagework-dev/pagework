import { describe, expect, it } from "vitest";
import { isMessageKey, t } from "../src/i18n/index.ts";

describe("t", () => {
  it("fills placeholders, formatting numbers for en-AU", () => {
    expect(t("status.pages.other", { pages: 1200 })).toBe("1,200 pages");
  });

  it("leaves a placeholder with no value as it is, so the gap is visible", () => {
    expect(t("status.page", { page: 2 })).toBe("Page 2 of {pages}");
  });

  it("knows which keys are in the translation file", () => {
    expect(isMessageKey("file.save")).toBe(true);
    expect(isMessageKey("file.nothing")).toBe(false);
  });
});
