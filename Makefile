.PHONY: dev db

dev:
	docker compose -f infra/docker-compose.yml up -d postgres
	pnpm db:generate
	pnpm db:deploy
	pnpm dev
