#!/bin/bash
set -e

# GitLab Slack Agent - Singleton Startup Script
# Ensures only one instance of the agent runs at a time

CONTAINER_NAME="gitlab-slack-agent"
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

cd "$PROJECT_DIR"

echo "🚀 Starting GitLab Slack Agent..."

# Check if .env file exists
if [ ! -f .env ]; then
    echo "❌ Error: .env file not found!"
    echo "📝 Please copy .env.example to .env and configure it:"
    echo "   cp .env.example .env"
    exit 1
fi

# Check if another instance is already running
if docker ps --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}$"; then
    echo "⚠️  Container '${CONTAINER_NAME}' is already running!"
    echo "📊 Current status:"
    docker ps --filter "name=${CONTAINER_NAME}" --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
    echo ""
    echo "💡 To restart, run: ./scripts/restart.sh"
    echo "💡 To stop, run: ./scripts/stop.sh"
    echo "💡 To view logs, run: ./scripts/logs.sh"
    exit 0
fi

# Check if container exists but is stopped
if docker ps -a --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}$"; then
    echo "🔄 Found stopped container, removing it..."
    docker rm "${CONTAINER_NAME}"
fi

# Build and start the container
echo "🏗️  Building Docker image..."
docker-compose build

echo "▶️  Starting container..."
docker-compose up -d

# Wait for container to start
sleep 2

# Check if container is running
if docker ps --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}$"; then
    echo "✅ GitLab Slack Agent started successfully!"
    echo ""
    echo "📊 Container status:"
    docker ps --filter "name=${CONTAINER_NAME}" --format "table {{.Names}}\t{{.Status}}\t{{.Image}}"
    echo ""
    echo "📝 View logs: docker logs -f ${CONTAINER_NAME}"
    echo "📝 Or run: ./scripts/logs.sh"
else
    echo "❌ Failed to start container!"
    echo "📋 Recent logs:"
    docker logs "${CONTAINER_NAME}" 2>&1 | tail -n 20
    exit 1
fi
