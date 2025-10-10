# GitLab Slack Agent

Automatically monitors Slack channels for GitLab pipeline failures and uses Claude Code or OpenCode to autonomously fix them.

## Features

- 🔍 Monitors Slack channels for GitLab pipeline failure notifications
- 📊 Fetches pipeline and job logs using `glab` CLI
- 🤖 Spawns Claude Code or OpenCode to autonomously fix issues
- 🔧 Creates branches, commits, and merge requests automatically
- 💬 Reports status back to Slack threads
- 📝 GitLab issue management (create, close, list, view) via Slack commands
- ⚙️ OpenCode system prompt support for custom AI behavior

## Prerequisites

- Node.js 18+ installed
- `glab` CLI installed and authenticated ([installation guide](https://gitlab.com/gitlab-org/cli))
- `claude` or `opencode` CLI installed
- A Slack workspace where you can create apps

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Create a Slack App

1. Go to https://api.slack.com/apps
2. Click "Create New App" → "From scratch"
3. Name it "GitLab Pipeline Fixer" and select your workspace
4. Configure the following:

#### Enable Socket Mode
- Go to **Settings** → **Socket Mode**
- Enable Socket Mode
- Create an app-level token with `connections:write` scope
- Save the token (starts with `xapp-`)

#### Add Bot Scopes
- Go to **OAuth & Permissions**
- Add these Bot Token Scopes:
  - `chat:write`
  - `channels:history`
  - `channels:read`
  - `reactions:write`
  - `app_mentions:read`

#### Enable Event Subscriptions
- Go to **Event Subscriptions**
- Enable Events
- Subscribe to bot events:
  - `message.channels`
  - `app_mention`

#### Install to Workspace
- Go to **Install App**
- Click "Install to Workspace"
- Authorize the app
- Copy the **Bot User OAuth Token** (starts with `xoxb-`)

### 3. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` and add your tokens:

```bash
SLACK_BOT_TOKEN=xoxb-your-bot-token
SLACK_APP_TOKEN=xapp-your-app-token
SLACK_SIGNING_SECRET=your-signing-secret
SLACK_CHANNEL_ID=C1234567890  # Your channel ID
CLI_AGENT=claude  # or 'opencode'
REPO_BASE_PATH=/tmp/gitlab-repos
```

**Finding your channel ID:**
- Right-click on the channel in Slack → "View channel details"
- Scroll to the bottom to find the Channel ID

### 4. Invite the Bot to Your Channel

In Slack, type:
```
/invite @GitLab Pipeline Fixer
```

### 5. Run the Agent

```bash
npm start
```

You should see:
```
⚡️ GitLab Slack Agent is running!
📡 Monitoring channel: C1234567890
🤖 Using CLI agent: claude
```

## How It Works

1. **Detection**: The bot monitors the configured Slack channel for messages about failed pipelines
2. **Parsing**: Extracts pipeline ID and project path from the message
3. **Fetching**: Uses `glab` CLI to fetch pipeline details and job logs
4. **Cloning**: Clones the repository to a local directory
5. **Fixing**: Spawns Claude/OpenCode with a detailed prompt containing error logs
6. **Automation**: The AI agent autonomously:
   - Analyzes the failure
   - Creates a fix branch
   - Makes necessary changes
   - Commits and pushes
   - Creates a merge request
7. **Reporting**: Posts the result back to the Slack thread

## Supported Message Formats

### Pipeline Failures

The bot recognizes various GitLab failure notification formats:

```
Pipeline #12345 failed in mygroup/myproject
```

```
Failed: https://gitlab.com/mygroup/myproject/-/pipelines/12345
```

```
Job build failed in pipeline #12345 for mygroup/myproject
```

### Issue Management Commands

The bot also supports GitLab issue management via Slack commands:

**Create an issue:**
```
create issue in mygroup/myproject: Fix the broken build
open issue in mygroup/myproject: Add feature X | This is the description
```

**Close an issue:**
```
close issue #123 in mygroup/myproject
close issue #123 in mygroup/myproject: Fixed by MR !456
```

**List issues:**
```
list issues in mygroup/myproject
list opened issues in mygroup/myproject
list closed issues in mygroup/myproject
```

**View issue details:**
```
show issue #123 in mygroup/myproject
view issue #123 in mygroup/myproject
```

## Configuration Options

| Variable | Description | Default |
|----------|-------------|---------|
| `SLACK_BOT_TOKEN` | Bot OAuth token | Required |
| `SLACK_APP_TOKEN` | App-level token for Socket Mode | Required |
| `SLACK_SIGNING_SECRET` | Slack signing secret | Required |
| `SLACK_CHANNEL_ID` | Channel ID to monitor | Required |
| `CLI_AGENT` | Which CLI to use (`claude` or `opencode`) | `claude` |
| `REPO_BASE_PATH` | Where to clone repositories | `/tmp/gitlab-repos` |
| `OPENCODE_SYSTEM_PROMPT` | System prompt for OpenCode (when using `opencode`) | - |
| `GITLAB_TOKEN` | GitLab token (optional, uses glab auth) | - |

### OpenCode System Prompt

When using `CLI_AGENT=opencode`, you can optionally provide a system prompt via the `OPENCODE_SYSTEM_PROMPT` environment variable. This will be passed to OpenCode using:

```bash
opencode run "YOUR_SYSTEM_PROMPT"
```

Example:
```bash
OPENCODE_SYSTEM_PROMPT="You are a helpful coding assistant that fixes CI/CD pipeline failures. Be thorough and test your changes."
```

The user prompt (containing pipeline failure details) will be sent via stdin to the OpenCode process.

## Running with Docker (Recommended)

### Prerequisites

- Docker Desktop, Colima, or any Docker-compatible runtime
- `glab` CLI authenticated on your host machine

### Using Colima (macOS)

If you're using Colima instead of Docker Desktop:

```bash
# Install Colima (if not already installed)
brew install colima

# Start Colima
colima start

# Verify Docker is working
docker ps
```

### Quick Start with Docker

1. **Configure environment:**
   ```bash
   cp .env.example .env
   # Edit .env with your credentials
   ```

2. **Authenticate glab CLI (required):**
   ```bash
   glab auth login
   ```
   This creates `~/.config/glab/config.yml` which is mounted into the container.

3. **Start the agent:**
   ```bash
   ./scripts/start.sh
   ```

### Docker Management Scripts

The project includes convenient scripts for managing the Docker container:

| Script | Make Command | Description |
|--------|--------------|-------------|
| `./scripts/start.sh` | `make start` | Start the agent (singleton - prevents multiple instances) |
| `./scripts/stop.sh` | `make stop` | Stop the agent |
| `./scripts/restart.sh` | `make restart` | Restart the agent |
| `./scripts/logs.sh` | `make logs` | View live logs |
| `./scripts/status.sh` | `make status` | Check agent status and resource usage |

**Tip**: Run `make help` to see all available commands.

### Manual Docker Commands

If you prefer manual control:

```bash
# Build the image
docker-compose build

# Start in detached mode
docker-compose up -d

# View logs
docker logs -f gitlab-slack-agent

# Stop
docker-compose down

# Rebuild and restart
docker-compose up -d --build
```

### Docker Features

- **Singleton enforcement**: Only one instance can run at a time
- **Auto-restart**: Container restarts automatically on failure
- **Persistent storage**: Cloned repositories are stored in a Docker volume
- **Health checks**: Built-in health monitoring
- **Resource limits**: Configured for efficient resource usage
- **Logging**: JSON logs with rotation (10MB max, 3 files)

## Development

Run in watch mode (without Docker):
```bash
npm run dev
```

Run with Docker in development mode:
```bash
docker-compose up --build
```

## Troubleshooting

### Docker Issues

#### Container won't start
```bash
# Check logs
./scripts/logs.sh

# Verify .env is configured
cat .env

# Check Docker is running
docker ps
```

#### "glab authentication required" in container
Make sure you've authenticated glab on your host machine:
```bash
glab auth login
```
The `~/.config/glab` directory is mounted into the container.

#### Container keeps restarting
```bash
# Check logs for errors
docker logs gitlab-slack-agent

# Verify all environment variables are set
docker exec gitlab-slack-agent env | grep SLACK
```

#### Colima issues
```bash
# Restart Colima
colima stop
colima start

# Check status
colima status
```

### General Issues

#### "glab: command not found"
Install glab: `brew install glab` (macOS) or see [installation guide](https://gitlab.com/gitlab-org/cli)

#### "glab: authentication required"
Run: `glab auth login`

#### Bot doesn't respond to messages
- Ensure the bot is invited to the channel
- Check `SLACK_CHANNEL_ID` matches your channel
- Verify event subscriptions are enabled in Slack app settings
- Check logs: `./scripts/logs.sh` (Docker) or `docker logs gitlab-slack-agent`

#### Agent times out
- Default timeout is 30 minutes
- For complex fixes, consider increasing the timeout in `src/agents/cliAgent.js`

## Security Notes

- Never commit `.env` file
- Use a GitLab token with minimal required permissions
- Run the agent in a secure environment (not on developer machines)
- Review auto-generated merge requests before merging

## License

MIT
