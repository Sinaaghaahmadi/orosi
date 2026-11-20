.PHONY: install dev db migrate seed build up down logs lint typecheck clean

install:        ## install all workspaces
	pnpm install

dev:            ## start Postgres (docker) + all apps in watch mode
	docker compose -f docker-compose.dev.yml up -d
	pnpm dev

db:             ## start only Postgres + Adminer
	docker compose -f docker-compose.dev.yml up -d

migrate:        ## apply migrations to the dev database
	pnpm db:migrate

seed:           ## seed Example Tower fixture data
	pnpm db:seed

build:          ## build all apps
	pnpm build

up:             ## full stack behind nginx (http://localhost)
	docker compose up -d --build

down:
	docker compose down

logs:
	docker compose logs -f --tail=100

lint:
	pnpm lint

typecheck:
	pnpm typecheck

clean:
	rm -rf node_modules apps/*/node_modules apps/*/.next apps/api/dist packages/*/node_modules
