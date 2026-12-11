.PHONY: dev

dev:
	pnpm db:generate
	pnpm db:deploy
	pnpm dev
