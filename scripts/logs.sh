#!/bin/bash
set -e

# GitLab Slack Agent - Logs Script

CONTAINER_NAME="gitlab-slack-agent"

if docker ps --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}$"; then
    echo "📋 Showing logs for ${CONTAINER_NAME} (Ctrl+C to exit)..."
    echo "---"
    docker logs -f --tail 100 "${CONTAINER_NAME}"
else
    echo "❌ Container '${CONTAINER_NAME}' is not running!"
    echo ""
    echo "Last logs from stopped container:"
    docker logs --tail 50 "${CONTAINER_NAME}" 2>&1 || echo "No logs available"
fi
