.PHONY: up down dev check reset-db

up:
	docker compose up -d
	@for i in $$(seq 1 60); do \
		docker compose exec -T postgis pg_isready -h 127.0.0.1 -U wandermap -d wandermap >/dev/null 2>&1 && exit 0; \
		sleep 1; \
	done; \
	echo "PostGIS not ready after 60s" >&2; exit 1

down:
	docker compose down

dev: up
	pnpm dev

check:
	pnpm lint
	pnpm depcruise
	pnpm typecheck
	pnpm test

reset-db:
	docker compose down -v
