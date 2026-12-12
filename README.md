# Docu Chat RAG

Private, account-scoped chat for PDF documents. The first version provides sign-up/sign-in, PDF upload, table-preserving text chunk extraction, page metadata, OpenRouter embeddings and chat completions, active-version retrieval, grounded citations, and complete document deletion.

## Run locally

Requirements:
- Node.js 22.12+
- pnpm 10+
- A Neon Postgres project
- An OpenRouter API key
- Prisma CLI 7.10.1 (pinned in the workspace; use the `pnpm db:*` scripts)

```bash
pnpm install
if (!(Test-Path .env)) { Copy-Item .env.example .env }
# Replace DATABASE_URL and DATABASE_URL_UNPOOLED with your Neon connection strings.
pnpm db:generate
pnpm db:deploy
pnpm dev
```

Open `http://localhost:3000`. Set `OPENROUTER_API_KEY` in `.env` before uploading or chatting.

If sign-in or sign-up reports that the API cannot be reached, start both services with `pnpm dev` from the repository root and verify `http://localhost:3001/api/health` returns `{"status":"ok"}`.

Use Neon's pooled URL (host includes `-pooler`) as `DATABASE_URL` for the API, and the direct/unpooled URL as `DATABASE_URL_UNPOOLED` for Prisma migrations. The migration enables the `vector` extension and stores 2048-dimensional embeddings.

## Architecture

- `apps/web`: Next.js and Tailwind-compatible CSS UI
- `apps/api`: Express API, authentication, ingestion, retrieval, and OpenRouter integration
- `packages/shared`: shared public types
- `prisma/schema.prisma`: Prisma models and migrations
- Neon Postgres/pgvector: metadata and vector storage; the `@prisma/adapter-neon` driver adapter uses the pooled URL
- Local filesystem: uploaded PDF storage

## OpenRouter setup

```dotenv
OPENROUTER_API_KEY=...
OPENROUTER_CHAT_MODEL=nvidia/nemotron-3.5-lightning:free
OPENROUTER_EMBEDDING_MODEL=nvidia/nemotron-3.5-embed-1b:free
OPENROUTER_EMBEDDING_DIMENSIONS=2048
```

Use free models only if they are available in your OpenRouter account. Chat and embedding model IDs are independently configurable. The embedding response must have exactly 2048 dimensions or ingestion fails safely.

The workspace uses Prisma 7.10.1. Database connection URLs are configured in `prisma.config.ts`, not in `schema.prisma`. Migrations use `DATABASE_URL_UNPOOLED`; application queries use `DATABASE_URL`. Run Prisma through `pnpm db:generate`, `pnpm db:migrate`, or `pnpm db:deploy`; do not install or invoke a global Prisma version.

## Deploy the web app to Vercel

The Next.js frontend can be deployed to Vercel, but the Express API must run as a separate persistent service. PDF uploads and ingestion use filesystem storage and in-process work, so do not deploy the API as a Vercel serverless function. Configure persistent storage for the API service and set `STORAGE_DIR` to its mounted path.

1. Push the repository to GitHub and import it as a Vercel project.
2. Set the Vercel project's **Root Directory** to `apps/web`. Keep the detected Next.js framework and pnpm install/build settings.
3. Before deploying the web app, deploy `apps/api` to a Node.js host that supports persistent disk. Set its start command to `pnpm start` (after `pnpm build`) and provide `DATABASE_URL`, `SESSION_SECRET`, `OPENROUTER_API_KEY`, `WEB_URL`, `COOKIE_SECURE=true`, and `STORAGE_DIR`. Set `PORT` if the host requires it; the API listens on it automatically. Set `STORAGE_DIR` to the host's persistent volume mount, not its temporary filesystem.
4. In Vercel's Environment Variables, set `API_ORIGIN` to the API's HTTPS origin, for example `https://your-api-service.example.com` (no trailing slash). Set it for Production and Preview if both deployments use that API. The Next.js rewrite proxies `/api/*` through the Vercel domain so the session cookie remains same-origin. Do not set `NEXT_PUBLIC_API_URL` for this proxy setup.
5. Deploy the web app, then test sign-up/sign-in, PDF upload, document readiness, chat answers, and document deletion. Verify Vercel's `/api/health` returns `{"status":"ok"}`.

For the API service, run `pnpm db:deploy` once with `DATABASE_URL_UNPOOLED` configured before accepting production traffic. Keep Neon/OpenRouter credentials only in the API host's environment; do not add them to Vercel client-visible variables. Vercel handles the web app only—the backend and persistent PDF storage need their own hosting.

## Data and privacy

Every document query includes the authenticated user ID. Deleting a document removes its database record, versions, chunks and embeddings, uploaded files, and associated chat records. Sessions are signed HMAC cookies and secrets are environment-only.

## Document versions

Uploading a PDF with the same document title creates a new immutable version. Retrieval only uses versions marked active and ready. The previous version is deactivated only after all chunks for the new version are embedded successfully.

## Trade-offs

- Neon Postgres with pgvector is used instead of a separate vector database to keep operations simple.
- The selected 2048-dimension `vector` uses exact similarity search. Standard HNSW vector indexes cap at 2000 dimensions; if scale requires approximate indexes, evaluate `halfvec(2048)` or a compatible embedding model before changing the embedding contract.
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

The test suite covers workspace build gates and baseline contracts. Database integration acceptance requires a Neon development branch with pgvector enabled, a test account, and a live OpenRouter key.
