import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.env") });

const envSchema = z.object({
  DATABASE_URL: z.string().url(),
  SESSION_SECRET: z.string().min(32),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_CHAT_MODEL: z.string().default("nvidia/nemotron-3.5-lightning:free"),
  OPENROUTER_EMBEDDING_MODEL: z.string().default("nvidia/nemotron-3.5-embed-1b:free"),
  OPENROUTER_EMBEDDING_DIMENSIONS: z.coerce.number().default(2048),
  COOKIE_SECURE: z.enum(["true", "false"])
    .default(process.env.NODE_ENV === "production" ? "true" : "false")
    .transform((value) => value === "true"),
  API_PORT: z.coerce.number().default(Number(process.env.PORT || 3001)),
  WEB_URL: z.string().default("http://localhost:3000"),
  STORAGE_DIR: z.string().default("./storage")
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid environment: ${parsed.error.issues.map((issue) => issue.path.join(".")).join(", ")}`);
}

export const config = parsed.data;
