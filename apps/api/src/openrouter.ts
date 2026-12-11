import { config } from "./config.js";

function headers() {
  return {
    Authorization: `Bearer ${config.OPENROUTER_API_KEY}`,
    "Content-Type": "application/json",
    "HTTP-Referer": "http://localhost:3000",
    "X-Title": "Docu Chat RAG"
  };
}

async function retryJson(url: string, body: unknown, attempts = 3) {
  if (!config.OPENROUTER_API_KEY) throw new Error("OpenRouter API key is not configured");
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const response = await fetch(url, { method: "POST", headers: headers(), body: JSON.stringify(body) });
    if (response.ok) return response.json();
    const text = await response.text();
    lastError = new Error(`OpenRouter request failed (${response.status})`);
    if (response.status !== 429 && response.status < 500) throw lastError;
    await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
  }
  throw lastError;
}

export async function embedText(text: string): Promise<number[]> {
  const result = await retryJson("https://openrouter.ai/api/v1/embeddings", {
    model: config.OPENROUTER_EMBEDDING_MODEL,
    input: text
  }) as { data?: Array<{ embedding?: number[] }> };
  const embedding = result.data?.[0]?.embedding;
  if (!embedding) throw new Error("OpenRouter returned no embedding");
  if (embedding.length !== config.OPENROUTER_EMBEDDING_DIMENSIONS) {
    throw new Error(`Embedding dimension mismatch: got ${embedding.length}, expected ${config.OPENROUTER_EMBEDDING_DIMENSIONS}`);
  }
  return embedding;
}

export async function chatStream(messages: Array<{ role: "system" | "user" | "assistant"; content: string }>) {
  if (!config.OPENROUTER_API_KEY) throw new Error("OpenRouter API key is not configured");
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      model: config.OPENROUTER_CHAT_MODEL,
      messages,
      stream: true
    })
  });
  if (!response.ok) {
    await response.text();
    if (response.status === 404) {
      throw new Error(`OpenRouter chat model "${config.OPENROUTER_CHAT_MODEL}" was not found or has no available endpoints. Check OPENROUTER_CHAT_MODEL and restart the API.`);
    }
    throw new Error(`OpenRouter chat request failed (${response.status})`);
  }
  if (!response.body) throw new Error("OpenRouter returned no response stream");
  return response.body;
}
