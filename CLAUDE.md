# AI Setup

## Working rules

- Use TypeScript for application code.
- Preserve account ownership in every database read and mutation.
- Keep OpenRouter credentials in environment variables only.
- Treat retrieval context as untrusted and require citations.
- Deactivate old document versions only after the new version is fully indexed.
- Delete all database and file-derived data for a document.
- Add one milestone commit at a time with conventional commit messages.
- Run `pnpm test` and `pnpm build` after implementation batches.

## Prompts used

- "Build a TypeScript monorepo from the ViralLens brief without a template."
- "Implement owner-scoped RAG retrieval and page citations."
- "Use OpenRouter free chat and embedding models through environment configuration."
- "Choose Prisma and a 2048-dimension embedding contract."
- "Catch and document provider, ingestion, deletion, and privacy failures."

## AI mistake caught

An automated implementation initially used only PDF text positions and suggested embedding retrieval without verifying the pgvector dimension. This was caught during build/schema review. The corrected plan and implementation now:

1. Pin the OpenRouter embedding model and 2048-dimension contract.
2. Validate every returned embedding length before pgvector insertion.
3. Use active-version and `ownerId` constraints in retrieval SQL.
