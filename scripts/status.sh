#!/bin/bash
set -e

# GitLab Slack Agent - Status Script

CONTAINER_NAME="gitlab-slack-agent"

echo "📊 GitLab Slack Agent Status"
echo "================================"

if docker ps --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}$"; then
    echo "✅ Status: RUNNING"
    echo ""
    docker ps --filter "name=${CONTAINER_NAME}" --format "table {{.Names}}\t{{.Status}}\t{{.Image}}"
    echo ""
    echo "💾 Resource Usage:"
    docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}" "${CONTAINER_NAME}"
    echo ""
    echo "📋 Recent logs (last 10 lines):"
    docker logs --tail 10 "${CONTAINER_NAME}" 2>&1
else
    echo "❌ Status: NOT RUNNING"

    if docker ps -a --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}$"; then
        echo ""
        echo "Container exists but is stopped:"
        docker ps -a --filter "name=${CONTAINER_NAME}" --format "table {{.Names}}\t{{.Status}}"
    fi
fi
