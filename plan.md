# Implementation Plan: Chat With Your Documents

**Date**: 2026-12-10 | **Spec**: ViralLens Take-Home brief

## Summary

Build and ship a greenfield, multi-tenant RAG application in 48 hours. The product will let authenticated users upload PDFs, ingest and index document text and tables, ask natural-language questions, receive grounded answers with page-level citations, replace superseded document versions, and delete documents with all derived data removed. The implementation will use TypeScript throughout, Next.js/Tailwind on the frontend, Express on the backend, Neon Postgres with pgvector for durable metadata and embeddings, OpenRouter for configurable free chat and embedding models, and one-command local startup.

## Technical Context

**Language/Version**: TypeScript 5, Node.js 22.12+
**Primary Dependencies**: Next.js, Tailwind CSS, Express, Prisma 7, Neon Postgres, `@prisma/adapter-neon`, pgvector, PDF parsing library, OpenRouter OpenAI-compatible chat API, OpenRouter embedding API
**Storage**: Neon Postgres with pgvector for users, documents, versions, chunks, embeddings, chats, messages, and citations; local filesystem for uploaded PDFs in the MVP
**Testing**: Vitest for backend logic, React Testing Library for key UI, Playwright for critical browser journeys
**Target Platform**: Web application; Neon-managed PostgreSQL with pgvector
**Performance Goals**: Typical PDF ingest completed asynchronously, chat responses streamed, retrieval limited to the current user's active documents
**Constraints**: 48-hour deadline, Neon pooled connection for API traffic and direct connection for Prisma migrations, secrets out of source control, document isolation, complete deletion, citations with source location, newer document versions supersede older content, and free-model availability/rate limits are handled gracefully

## Constitution Check

No project constitution was provided. The plan adopts these explicit submission constraints:

- TypeScript throughout: PASS
- Next.js and Tailwind frontend: PASS
- Express backend: PASS
- Secrets remain environment-only: PASS
- Built from scratch rather than a chat-with-documents template: PASS
- Commit history retained: PASS
- README, AI setup, demo evidence, and deployment instructions delivered: PASS
- Document privacy and deletion are product requirements, not optional features: PASS

## Applied Guidelines

- No migration-specific guideline skill matched: this is a greenfield build.
- Security-first boundaries: enforce authentication and `userId` scoping in every document, chunk, chat, and delete operation.
- Transactional lifecycle: create version records before ingestion, activate one version atomically, and remove derived rows in one owner-scoped operation.
- Evidence-first answers: return only grounded claims and include document name, version, and page number for every citation.
- Operational simplicity: prefer managed PostgreSQL/hosted vector search or PostgreSQL pgvector over adding a separate vector database for this assignment.
- OpenRouter-first provider boundary: use `OPENROUTER_API_KEY`, `OPENROUTER_CHAT_MODEL`, `OPENROUTER_EMBEDDING_MODEL`, and `OPENROUTER_EMBEDDING_DIMENSIONS` only through environment variables. Model IDs must be configurable and no provider key belongs in source control.
- Embedding contract: default `OPENROUTER_EMBEDDING_MODEL=nvidia/nemotron-3.5-embed-1b:free` and `OPENROUTER_EMBEDDING_DIMENSIONS=2048`; validate the returned vector length before database insertion and reject mismatches.
- Prisma is the chosen ORM for typed client access, migrations, and a clear `schema.prisma` schema.
- Neon connections: use `DATABASE_URL` (pooled Neon hostname) in the API and `DATABASE_URL_UNPOOLED` (direct Neon hostname) for Prisma CLI migrations. Use a Neon development branch for migrations and tests; never run destructive resets against production.
- Enable Neon pgvector with `CREATE EXTENSION IF NOT EXISTS vector;` before creating the embedding column. The selected 2048-dimensional `vector` supports exact similarity search; standard HNSW indexing for `vector` is limited to 2000 dimensions, so indexed retrieval at scale would require `halfvec(2048)` or another compatible embedding contract.
- Free-tier reliability: limit ingestion concurrency, use retries with backoff and clear provider errors, avoid assumptions about one model remaining available, and document that answer quality depends on the selected free model.

## Implementation Steps

### Step 1: Scaffold and reproducible repository
- **Requirements**: REQ-009, REQ-010, REQ-011
- **Design inputs**: ViralLens brief submission and run/demo requirements
- **Description**: Create the monorepo, initialize Git, configure Neon connection placeholders, establish startup scripts, and add CI-ready lint/build/test commands.

### Step 2: Authentication and account-scoped data model
- **Requirements**: REQ-001, REQ-003
- **Design inputs**: Brief sign-up requirement and private-document requirement
- **Description**: Add sign-up/sign-in, session validation, owner-scoped database entities, Neon Postgres connectivity, and separate pooled/direct connection configuration.

### Step 3: Upload and PDF ingestion pipeline
- **Requirements**: REQ-002, REQ-004
- **Design inputs**: Upload and PDF/table requirements
- **Description**: Implement authenticated upload, size/type validation, object storage or local persistence, PDF text/table extraction, chunking, configurable OpenRouter embedding generation, and ingestion status.

### Step 4: Version resolution and atomic supersession
- **Requirements**: REQ-006
- **Design inputs**: Brief requirement that newer versions cannot answer from old content
- **Description**: Detect or accept document identity, create immutable versions, and only retrieve/serve chunks from the active version.

### Step 5: RAG chat with citations
- **Requirements**: REQ-005, REQ-008
- **Design inputs**: Plain-language chat and source-citation requirements
- **Description**: Build chat/session APIs, scoped hybrid retrieval, grounded prompt construction, streamed answers, and page-level citation metadata.

### Step 6: Delete and privacy controls
- **Requirements**: REQ-003, REQ-007
- **Design inputs**: Private-document and delete requirements
- **Description**: Implement owner-scoped deletion across file, chunks, embeddings, chat references, and all derived records, with confirmation and post-delete verification.

### Step 7: Ship-quality UI
- **Requirements**: REQ-002, REQ-005, REQ-006, REQ-007, REQ-008
- **Design inputs**: Upload, chat, source inspection, and deletion user needs
- **Description**: Add upload/status, document library/version UI, chat stream, citation drawer, empty/loading/error states, and responsive Tailwind styling.

### Step 8: Verification, documentation, and evidence
- **Requirements**: REQ-009, REQ-010, REQ-011
- **Design inputs**: Submission requirements
- **Description**: Run unit/integration/browser checks, document architecture and trade-offs, capture the AI setup and one caught AI mistake, record a demo, and prepare deployment.

## Project Structure

```text
.
├── apps/
│   ├── web/                 # Next.js, Tailwind, auth UI, chat/document screens
│   └── api/                 # Express TypeScript API
├── packages/
│   └── shared/              # Shared types and validation schemas
├── prisma/
│   ├── migrations/
│   └── schema.prisma
├── CLAUDE.md
├── README.md
├── demo/
│   └── README.md
├── .env.example
├── package.json
└── pnpm-workspace.yaml
```

## Testing Strategy

- **appType**: Mixed: Next.js UI, Express API, background ingestion, and PostgreSQL persistence
- **Critical user journeys**:
  1. Sign up/sign in and see no documents belonging to another account.
  2. Upload a PDF with tables, wait for successful indexing, and view ingestion status.
  3. Ask a question and verify the answer has accurate document/version/page citations.
  4. Upload a newer version and prove old-version chunks are excluded.
  5. Delete a document and verify file, chunk, embedding, and chat-derived records are absent.
- **primaryValidationStack**: Unit tests with Vitest; API integration tests against PostgreSQL; Playwright end-to-end tests.
- **fallbackMatrix**:
  - `infra-tier`: Neon development branch with pgvector. Use an isolated Neon branch for tests; SQLite is not an acceptance substitute.
  - `browser-tier`: Playwright → targeted React Testing Library and manual browser verification.
- **Environment requirements**: Node 22.12+, pnpm, a Neon development branch with pooled and direct connection strings, and a valid `OPENROUTER_API_KEY` plus available OpenRouter chat and embedding model IDs for live RAG tests. The default embedding contract is 2048 dimensions.
- **knownGaps**: Free OpenRouter model availability, context limits, and provider behavior can change; mock provider contracts are used for unit tests, while a small real-document smoke test validates provider integration. A Neon development branch is required for database integration tests. Embedding and chat model IDs remain independently configurable.
- **Test data strategy**: Use generated PDFs and fixtures isolated by UUID; never commit real user documents or secrets.
- **Acceptance criteria**: PASS requires all five critical journeys, owner scoping, active-version isolation, citation presence, delete verification, and successful one-command startup.
- **Validation review expectations**: Reviewer confirms source privacy, citation correctness, version behavior, deletion completeness, and README accuracy.

## Phase 1: Setup

- [ ] T001 [Plan:1.1] Initialize Git and the pnpm monorepo at `package.json`, `pnpm-workspace.yaml`, and root scripts
- [ ] T002 [P] [Plan:1.1] Create Next.js and Tailwind app in `apps/web`
- [ ] T003 [P] [Plan:1.1] Create Express TypeScript app and shared package in `apps/api` and `packages/shared`
- [ ] T004 [Plan:1.1] Document Neon as the database target and configure the required pooled/direct connection environment variables
- [ ] T005 [Plan:1.1] Add `.env.example`, `.gitignore`, and OpenRouter secret/model-configuration documentation
- [ ] T006 [Plan:1.1] Add lint, formatting, build, test, and `dev` scripts to root `package.json`
- [ ] T007 [Plan:1.1] Create the first planning commit and tag it with a conventional commit message

## Phase 2: Foundational

- [ ] T008 [Plan:2.1] Add the Prisma PostgreSQL schema in `prisma/schema.prisma` for users, documents, document versions, chunks, 2048-dimensional pgvector embeddings, chats, messages, and citations
- [ ] T009 [Plan:2.1] Add Prisma migrations using `DATABASE_URL_UNPOOLED` and enable pgvector on the Neon development branch under `prisma/migrations`
- [ ] T010 [Plan:2.1] Implement environment validation and OpenRouter configuration in `apps/api/src/config` for `OPENROUTER_API_KEY`, `OPENROUTER_CHAT_MODEL`, `OPENROUTER_EMBEDDING_MODEL`, and `OPENROUTER_EMBEDDING_DIMENSIONS`
- [ ] T011 [Plan:2.1] Implement auth middleware and signed session handling in `apps/api/src/auth`
- [ ] T012 [Plan:2.1] Implement shared API types and request/response schemas in `packages/shared`
- [ ] T013 [P] [Plan:2.1] Add API health, configuration, and error-handling middleware
- [ ] T014 [Plan:2.1] Commit the authentication and database foundation

## Phase 3: P1 - Private Account and Upload

- [ ] T015 [US1] [Plan:2.1,7.1] Create sign-up/sign-in UI and protected route shell in `apps/web/app`
- [ ] T016 [US1] [Plan:2.1] Add account-session API routes in `apps/api/src/routes/auth.ts`
- [ ] T017 [US1] [Plan:2.1] Enforce owner checks in every document query and mutation
- [ ] T018 [US2] [Plan:3.1,7.1] Create upload dropzone and document-library UI in `apps/web/components`
- [ ] T019 [US2] [Plan:3.1] Implement authenticated multipart upload in `apps/api/src/routes/documents.ts`
- [ ] T020 [US2] [Plan:3.1] Validate PDF type, maximum size, duplicate names, and MIME mismatch
- [ ] T021 [US2] [Plan:3.1] Persist uploaded files and create an immutable document-version record
- [ ] T022 [US2] [Plan:3.1] Add ingestion status and polling UI in `apps/web/components`
- [ ] T023 [US1] [P] [Plan:3.1] Add privacy and owner-scoping integration tests
- [ ] T024 [US1] [Plan:2.1,3.1] Commit the private-account and upload milestone

## Phase 4: P1 - Reliable PDF Ingestion

- [ ] T025 [US2] [Plan:3.1] Implement PDF text extraction and table-preserving chunking in `apps/api/src/services/pdf`
- [ ] T026 [US2] [Plan:3.1] Add page-number and bounding-area metadata to extracted chunks
- [ ] T027 [US2] [Plan:3.1] Add the `nvidia/nemotron-3.5-embed-1b:free` OpenRouter embedding client, 2048-dimension validation, and pgvector writes in `apps/api/src/services/embeddings`
- [ ] T028 [US2] [Plan:3.1] Mark ingestion complete or failed with safe provider-error reporting and OpenRouter rate-limit/backoff handling
- [ ] T029 [US2] [Plan:4.1] Implement version identity and immutable-version activation in `apps/api/src/services/versions`
- [ ] T030 [US2] [Plan:4.1] Ensure retrieval queries only select the active version
- [ ] T031 [US2] [Plan:3.1] Add ingestion integration tests using fixture PDFs with tables and verify embedding vectors contain exactly 2048 dimensions
- [ ] T032 [US2] [Plan:3.1,4.1] Commit the ingestion and version milestone

## Phase 5: P1 - Grounded RAG Chat

- [ ] T033 [US3] [Plan:5.1,7.1] Create chat and citation UI in `apps/web/components/chat`
- [ ] T034 [US3] [Plan:5.1] Implement chat creation and message-history API routes
- [ ] T035 [US3] [Plan:5.1] Implement owner-scoped active-document vector retrieval
- [ ] T036 [US3] [Plan:5.1] Add retrieval limits and re-ranking or metadata filtering where useful
- [ ] T037 [US3] [Plan:5.1] Add the grounded system prompt, unsupported-answer handling, and configurable OpenRouter free chat-model selection
- [ ] T038 [US3] [Plan:5.1] Stream OpenRouter chat responses and citation payloads to the UI with timeout, retry/backoff, and rate-limit handling
- [ ] T039 [US3] [Plan:5.1] Render document name, version, page number, and source excerpt
- [ ] T040 [US3] [Plan:5.1] Add tests for scoped retrieval, citation payload shape, streaming, embedding-dimension mismatches, and OpenRouter provider failures
- [ ] T041 [US3] [Plan:5.1] Commit the grounded chat milestone

## Phase 6: P1 - Complete Deletion and UI Polish

- [ ] T042 [US4] [Plan:6.1,7.1] Add delete confirmation and document-removal UI
- [ ] T043 [US4] [Plan:6.1] Implement transactional owner-scoped deletion across file, version, chunks, embeddings, and chat references
- [ ] T044 [US4] [Plan:6.1] Verify deleted IDs and content cannot be retrieved
- [ ] T045 [US4] [Plan:6.1] Add deletion integration tests and cross-account denial tests
- [ ] T046 [P] [Plan:7.1] Add loading, empty, upload-failure, ingestion-failure, and chat-error states
- [ ] T047 [P] [Plan:7.1] Improve responsive layout and accessibility in `apps/web`
- [ ] T048 [US4] [Plan:6.1,7.1] Commit the deletion and UI milestone

## Phase 7: Polish and Submission

- [ ] T049 [Plan:8.1] Add README setup, Neon pooled/direct connection instructions, Prisma architecture, OpenRouter model and 2048-dimension configuration, decisions, trade-offs, omitted features, and provider risk documentation
- [ ] T050 [Plan:8.1] Add `CLAUDE.md` or Cursor rules and a one-mistake/verification record
- [ ] T051 [Plan:8.1] Add end-to-end Playwright coverage for auth, upload, chat, version, delete, and isolation flows
- [ ] T052 [Plan:8.1] Run lint, build, unit, integration, and browser validation
- [ ] T053 [Plan:8.1] Prepare and verify the deployed URL or one-command local startup
- [ ] T054 [Plan:8.1] Record the short demo and decision-defense video
- [ ] T055 [Plan:8.1] Produce a final release commit and verify the repository commit history

## Requirement Mapping

| REQ ID | Description | Plan Items | Implementation Evidence |
|--------|-------------|------------|------------------------|
| REQ-001 | A person can sign up, sign in, and maintain a private account | 2.1, 3.1 | auth middleware/routes and protected Next.js UI |
| REQ-002 | An authenticated person can upload documents | 3.1, 7.1 | upload API, storage, status UI, document library |
| REQ-003 | One account cannot access or alter another account's documents | 2.1, 6.1 | owner-scoped queries, integration denial tests |
| REQ-004 | PDFs, including tables, are extracted and indexed with source location | 3.1 | table-preserving extraction, chunk/page metadata, pgvector |
| REQ-005 | Answers are grounded and show where information came from | 5.1, 7.1 | retrieval service, grounded prompt, citation payload/UI |
| REQ-006 | A newer version supersedes an older document version | 4.1 | immutable versions and active-version retrieval |
| REQ-007 | Deletion removes the document and all derived data | 6.1 | transactional deletion service and integration verification |
| REQ-008 | Users can ask plain-language questions and receive a usable streamed answer | 5.1, 7.1 | chat API/UI and streamed response |
| REQ-009 | Reviewer can run the app with a URL or one command | 1.1, 8.1 | Neon connection environment, startup scripts |
| REQ-010 | Submission explains setup, architecture, decisions, trade-offs, omissions, risks, and AI setup | 8.1 | README.md, CLAUDE.md or Cursor rules, demo evidence |
| REQ-011 | Repository has maintained commit history and no committed secrets | 1.1, 8.1 | conventional commits, `.gitignore`, `.env.example`, secret scan |

## Complexity Tracking

No constitution violations or required complexity exceptions are known.
