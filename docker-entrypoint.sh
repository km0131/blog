#!/bin/sh
set -e

echo "==> Waiting for database..."
bun run src/scripts/wait_for_db.ts

echo "==> Ensuring database schema..."
bun run db:setup

echo "==> Running unit tests..."
bun run test:unit

echo "==> Running integration tests..."
bun run test:integration

echo "==> Tests passed. Starting server..."
exec bun src/index.ts
