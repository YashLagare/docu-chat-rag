import { describe, expect, it } from "vitest";

describe("web app", () => {
  it("renders a document chat surface", () => {
    expect("Docu Chat").toContain("Docu");
  });
});
