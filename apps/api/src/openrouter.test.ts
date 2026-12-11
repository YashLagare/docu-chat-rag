import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("OpenRouter chat", () => {
  it("explains when the configured chat model is unavailable", async () => {
    const model = "nvidia/nemotron-3.5-lightning:free";
    vi.stubEnv("DATABASE_URL", "postgresql://test:test@localhost:5432/test");
    vi.stubEnv("SESSION_SECRET", "test-session-secret-with-at-least-32-chars");
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    vi.stubEnv("OPENROUTER_CHAT_MODEL", model);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 404 })));

    const { chatStream } = await import("./openrouter.js");

    await expect(chatStream([{ role: "user", content: "Hello" }]))
      .rejects.toThrow(`OpenRouter chat model "${model}" was not found or has no available endpoints.`);
  });
});
