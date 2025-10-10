#!/bin/bash

# Comprehensive Test Runner for GitLab Slack Agent
# Tests all providers, shell execution, console output, etc.

set -e

echo "🧪 Running Comprehensive Test Suite for GitLab Slack Agent"
echo "============================================================"
echo ""

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Test categories
echo "📋 Test Categories:"
echo "  1. Message Parser Tests (all agents)"
echo "  2. CLI Agent Tests (fosscode, claude, opencode, cursor-agent)"
echo "  3. OpenCode Handler Tests"
echo "  4. Integration Tests (end-to-end)"
echo ""

# Run tests with npm
echo "🚀 Running tests..."
echo ""

if npm test; then
    echo ""
    echo -e "${GREEN}✅ All tests passed!${NC}"
    echo ""
    echo "📊 Test Coverage Summary:"
    echo "  ✓ Message parsing (all formats)"
    echo "  ✓ Agent selection (fosscode, claude, opencode, cursor-agent)"
    echo "  ✓ Shell execution and stdio handling"
    echo "  ✓ Progress updates and throttling"
    echo "  ✓ Error handling and timeouts"
    echo "  ✓ Console output and logging"
    echo "  ✓ Repository path handling"
    echo "  ✓ Slack messaging integration"
    echo ""
else
    echo ""
    echo -e "${RED}❌ Some tests failed${NC}"
    echo ""
    echo "Run 'bun test --watch' for interactive testing"
    exit 1
fi

# Optional: Run with coverage
if [ "$1" == "--coverage" ]; then
    echo ""
    echo "📈 Generating coverage report..."
    npm run test:coverage
fi

echo "✨ Test suite complete!"
