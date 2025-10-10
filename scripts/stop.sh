#!/bin/bash
set -e

# GitLab Slack Agent - Stop Script

CONTAINER_NAME="gitlab-slack-agent"
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

cd "$PROJECT_DIR"

echo "🛑 Stopping GitLab Slack Agent..."

if docker ps --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}$"; then
    docker-compose down
    echo "✅ GitLab Slack Agent stopped successfully!"
else
    echo "ℹ️  Container '${CONTAINER_NAME}' is not running"
fi

# Clean up stopped container if it exists
if docker ps -a --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}$"; then
    echo "🧹 Removing stopped container..."
    docker rm "${CONTAINER_NAME}"
fi
