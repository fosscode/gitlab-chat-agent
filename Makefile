# GitLab Slack Agent - Makefile
.PHONY: help start stop restart logs status build clean install

# Default target
help:
	@echo "GitLab Slack Agent - Management Commands"
	@echo "========================================"
	@echo ""
	@echo "Docker Commands:"
	@echo "  make start    - Start the agent (singleton)"
	@echo "  make stop     - Stop the agent"
	@echo "  make restart  - Restart the agent"
	@echo "  make logs     - View live logs"
	@echo "  make status   - Check agent status"
	@echo "  make build    - Build Docker image"
	@echo "  make clean    - Stop and remove containers/volumes"
	@echo ""
	@echo "Development Commands:"
	@echo "  make install  - Install npm dependencies"
	@echo "  make dev      - Run in development mode (no Docker)"
	@echo ""

# Docker commands
start:
	@./scripts/start.sh

stop:
	@./scripts/stop.sh

restart:
	@./scripts/restart.sh

logs:
	@./scripts/logs.sh

status:
	@./scripts/status.sh

build:
	@docker-compose build

clean:
	@echo "🧹 Cleaning up Docker resources..."
	@docker-compose down -v
	@echo "✅ Cleanup complete"

# Development commands
install:
	@echo "📦 Installing dependencies..."
	@npm install
	@echo "✅ Dependencies installed"

dev:
	@echo "🔧 Starting in development mode..."
	@npm run dev

# Stop the current running process and start with Docker
migrate-to-docker:
	@echo "🔄 Migrating from local process to Docker..."
	@pkill -f "node src/index.js" || true
	@sleep 2
	@./scripts/start.sh
