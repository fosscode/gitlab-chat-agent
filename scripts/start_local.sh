#!/bin/bash

# Start the GitLab Slack Agent locally and save logs for review

LOG_DIR="logs"
LOG_FILE="$LOG_DIR/agent_$(date +%Y%m%d_%H%M%S).log"

# Create logs directory if it doesn't exist
mkdir -p "$LOG_DIR"

echo "Starting GitLab Slack Agent (Node.js)..."
echo "Logs will be saved to: $LOG_FILE"
echo "Press Ctrl+C to stop the agent"

# Set environment variables for local development
# export CUSTOM_REPO_PATH="$HOME/code/myproject"  # Uncomment and set to your local repo path
export CLI_AGENT="fosscode"

# Run Node.js with the main entry point
node src/index.js | tee "$LOG_FILE"

echo "Agent stopped. Logs saved to: $LOG_FILE"