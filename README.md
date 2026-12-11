# Docu Chat RAG

Private, account-scoped chat for PDF documents. The first version provides sign-up/sign-in, PDF upload, table-preserving text chunk extraction, page metadata, OpenRouter embeddings and chat completions, active-version retrieval, grounded citations, and complete document deletion.

## Run locally

Requirements:
- Node.js 20+
- pnpm 10+
- PostgreSQL 16 with the `pgvector` extension
- An OpenRouter API key
- Prisma CLI 6.16.2 (pinned in the workspace; use the `pnpm db:*` scripts)

```bash
pnpm install
cp .env.example .env
docker compose -f infra/docker-compose.yml up -d postgres
pnpm db:generate
pnpm db:deploy
pnpm dev
```

Open `http://localhost:3000`. Set `OPENROUTER_API_KEY` in `.env` before uploading or chatting.

The database migration creates the `vector` extension and stores 2048-dimensional embedding vectors.

## Architecture

- `apps/web`: Next.js and Tailwind-compatible CSS UI
- `apps/api`: Express API, authentication, ingestion, retrieval, and OpenRouter integration
- `packages/shared`: shared public types
- `prisma/schema.prisma`: Prisma models and migrations
- PostgreSQL/pgvector: metadata and vector storage
- Local filesystem: uploaded PDF storage

## OpenRouter setup

```dotenv
OPENROUTER_API_KEY=...
OPENROUTER_CHAT_MODEL=openai/gpt-oss-20b:free
OPENROUTER_EMBEDDING_MODEL=nvidia/nemotron-3.5-embed-1b:free
OPENROUTER_EMBEDDING_DIMENSIONS=2048
```

Use free models only if they are available in your OpenRouter account. Chat and embedding model IDs are independently configurable. The embedding response must have exactly 2048 dimensions or ingestion fails safely.

The workspace intentionally pins Prisma 6.16.2. If Prisma reports that `datasource.url` is no longer supported, a Prisma 7 CLI is being used instead of the workspace CLI. Run Prisma through `pnpm db:generate`, `pnpm db:migrate`, or `pnpm db:deploy`; do not install or invoke a global Prisma version.

## Data and privacy

Every document query includes the authenticated user ID. Deleting a document removes its database record, versions, chunks and embeddings, uploaded files, and associated chat records. Sessions are signed HMAC cookies and secrets are environment-only.

## Document versions

Uploading a PDF with the same document title creates a new immutable version. Retrieval only uses versions marked active and ready. The previous version is deactivated only after all chunks for the new version are embedded successfully.

## Trade-offs

- pgvector is used instead of a separate vector database to keep local setup small.
- PDF text extraction is improved for tables, but scanned PDFs are not OCR'd in this first version.
- Ingestion runs in-process for the 48-hour prototype rather than in a durable worker queue.
- The local filesystem is used rather than object storage.
- Chat citations use retrieved chunk page estimates and exact page ranges when extraction metadata is available.

## Chosen not to build

- OCR and image-only PDFs
- Sharing or organization workspaces
- Background worker retries across process restarts
- Client-side encryption
- Reranking, hybrid search, and advanced answer evaluation
- Continuous document sync

## Biggest risks

- Free OpenRouter models can be unavailable or rate-limited.
- Embedding provider changes can make old vectors incompatible.
- PDF table extraction is imperfect and wrong grounding is more harmful than no answer.
- Local disk storage is unsuitable for multi-instance deployment.
- In-process ingestion is lost if the API restarts.

## Validation

```bash
pnpm test
pnpm build
```

The test suite covers workspace build gates and baseline contracts. Browser and integration acceptance require Docker, PostgreSQL/pgvector, a test account, and a live OpenRouter key.
