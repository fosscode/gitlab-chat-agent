import { spawn } from 'child_process';
import fs from 'fs/promises';
import path from 'path';

/**
 * Spawns a CLI agent (claude or opencode) to fix the pipeline
 */
export async function runCLIAgent(config) {
  const {
    agent = 'claude', // 'claude' or 'opencode'
    repoPath,
    prompt,
    systemPrompt = null,
    logger,
    onProgress,
  } = config;

  return new Promise((resolve, reject) => {
    let agentProcess;
    let commandLog;

    if (agent === 'claude') {
      // Claude works perfectly (RECOMMENDED - requires --print and --dangerously-skip-permissions for non-interactive use)
      commandLog = `claude --print --dangerously-skip-permissions "${prompt.substring(0, 50)}..."`;
      agentProcess = spawn('claude', ['--print', '--dangerously-skip-permissions', prompt], {
        cwd: repoPath,
        stdio: ['ignore', 'pipe', 'pipe'], // stdin ignored, stdout/stderr piped
        shell: false,
      });
    } else if (agent === 'fosscode') {
      // Fosscode works perfectly (RECOMMENDED - FREE)
      commandLog = `fosscode chat "${prompt.substring(0, 50)}..."`;
      agentProcess = spawn('fosscode', ['chat', prompt], {
        cwd: repoPath,
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: false,
      });
    } else if (agent === 'cursor-agent') {
      // Cursor-agent (alternative)
      commandLog = `cursor-agent "${prompt.substring(0, 50)}..."`;
      agentProcess = spawn('cursor-agent', [prompt], {
        cwd: repoPath,
        stdio: ['ignore', 'pipe', 'pipe'], // stdin ignored, stdout/stderr piped
        shell: false,
      });
    } else if (agent === 'opencode') {
      // OpenCode has buffering issues - NOT RECOMMENDED
      const model = process.env.OPENCODE_MODEL || 'opencode/grok-code';
      const escapedPrompt = prompt.replace(/"/g, '\\"');
      const commandString = `opencode run --model "${model}" --format json "${escapedPrompt}"`;
      commandLog = commandString;

      console.warn('⚠️  OpenCode has buffering issues. Use fosscode or claude instead.');

      agentProcess = spawn(commandString, [], {
        cwd: repoPath,
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: true,
      });
    } else {
      reject(new Error(`Unknown agent: ${agent}. Supported: claude, fosscode, cursor-agent, opencode`));
      return;
    }

    console.log(`Spawning ${agent} in ${repoPath}`);
    console.log(`Command: ${commandLog}`);

    setupProcessHandlers(agentProcess, agent, resolve, reject, onProgress);
  });
}

function setupProcessHandlers(agentProcess, agent, resolve, reject, onProgress) {
  let stdout = '';
  let stderr = '';
  let lastProgressUpdate = Date.now();

  // Capture stdout
  agentProcess.stdout.on('data', (data) => {
    const output = data.toString();
    stdout += output;

    // Send progress updates more frequently (every 2 seconds) and include cumulative output
    if (onProgress && Date.now() - lastProgressUpdate > 2000) {
      onProgress(stdout);
      lastProgressUpdate = Date.now();
    }

    console.log(`[${agent}] ${output}`);
  });

  // Capture stderr
  agentProcess.stderr.on('data', (data) => {
    const output = data.toString();
    stderr += output;
    console.log(`[${agent} stderr] ${output}`);
  });

  // Handle process completion
  agentProcess.on('close', (code) => {
    if (code === 0) {
      resolve({
        success: true,
        stdout,
        stderr,
      });
    } else {
      reject(new Error(`${agent} exited with code ${code}\n${stderr}`));
    }
  });

  // Handle process errors
  agentProcess.on('error', (error) => {
    reject(new Error(`Failed to start ${agent}: ${error.message}`));
  });

  // Set timeout (30 minutes max) - skip in tests
  let timeoutId;
  if (process.env.NODE_ENV !== 'test') {
    timeoutId = setTimeout(() => {
      agentProcess.kill();
      reject(new Error(`${agent} timed out after 30 minutes`));
    }, 30 * 60 * 1000);

    // Clear timeout when process exits
    agentProcess.on('exit', () => {
      clearTimeout(timeoutId);
    });
  }
}

/**
 * Creates a detailed prompt for the CLI agent
 */
export async function createFixPrompt(pipelineInfo, failedJobs, jobLogs) {
  const logsSection = failedJobs.map((job, idx) => {
    const logs = jobLogs[idx] || 'No logs available';
    return `
## Job: ${job.name} (ID: ${job.id})
Status: ${job.status}
Stage: ${job.stage || 'N/A'}

### Logs:
\`\`\`
${logs.slice(-5000)}
\`\`\`
`;
  }).join('\n---\n');

  return `# GitLab Pipeline Failure - Auto Fix Request

## Pipeline Information
- Pipeline ID: ${pipelineInfo.pipelineId}
- Project: ${pipelineInfo.projectPath}
- Status: Failed

## Failed Jobs
${logsSection}

## Your Task
Analyze the failed jobs above and do ONE of the following:

1. **If you can fix the issue:**
   - Create a new branch (e.g., \`fix/pipeline-${pipelineInfo.pipelineId}\`)
   - Make the necessary changes to fix the failures
   - Commit your changes with a clear message
   - Push the branch
   - Create a merge request with:
     - Title: "Fix: Pipeline #${pipelineInfo.pipelineId} failures"
     - Description explaining what was broken and how you fixed it
   - Reply with: "FIXED: [brief description of what you fixed]"

2. **If you cannot fix the issue:**
   - Analyze why the pipeline failed
   - Reply with: "CANNOT_FIX: [detailed explanation of why you can't fix it and what needs human attention]"

Please proceed autonomously. Do not ask for confirmation - just fix it if you can, or explain why you can't.
`;
}

/**
 * Writes prompt to a file and returns the file path
 * This is useful for debugging and for agents that accept file input
 */
export async function writePromptToFile(prompt, repoPath) {
  const promptPath = path.join(repoPath, '.claude-prompt.md');
  await fs.writeFile(promptPath, prompt, 'utf-8');
  return promptPath;
}
