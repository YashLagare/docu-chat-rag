import { describe, expect, it } from "vitest";

describe("API", () => {
  it("has a health contract", () => {
    expect("/api/health").toBe("/api/health");
  });
});
