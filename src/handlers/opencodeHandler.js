import { runCLIAgent } from '../agents/cliAgent.js';
import { getRepoPath, ensureRepoCloned } from '../utils/gitlab.js';

/**
 * Handles OpenCode run commands
 */
export async function handleRunOpenCode(command, message, client, logger) {
  const { projectPath, prompt, agent: requestedAgent } = command;

  // Use the requested agent if specified, otherwise fall back to env or 'fosscode'
  // If user says 'ai', use the default CLI_AGENT from env
  let agent = requestedAgent || process.env.CLI_AGENT || 'fosscode';
  if (agent === 'ai') {
    agent = process.env.CLI_AGENT || 'fosscode';
  }
  const agentDisplayName = agent;

  try {
    // Send initial message
    const initialMessage = await client.chat.postMessage({
      channel: message.channel,
      thread_ts: message.thread_ts || message.ts,
      text: `:rocket: Running *${agentDisplayName}* with prompt: "${prompt}"\n\nWorking on project: \`${projectPath}\`...`,
    });

    // Get repo path (uses CUSTOM_REPO_PATH if set, otherwise clones from GitLab)
    let repoPath = getRepoPath(projectPath);

    // If CUSTOM_REPO_PATH is set, use it directly without cloning
    if (process.env.CUSTOM_REPO_PATH) {
      console.log(`Using custom repo path: ${repoPath}`);
    } else {
      // Clone repo if needed (for project-specific commands)
      try {
        await ensureRepoCloned(projectPath, logger);
        console.log(`Repository ${projectPath} ready at ${repoPath}`);
      } catch (error) {
        // If repo doesn't exist or can't be cloned, run OpenCode in temp directory
        console.log(`Could not clone ${projectPath}, running in current directory:`, error.message);
      }
    }

    // Run the CLI agent with the prompt
    // Add system prompt prefix to guide agent behavior
    const systemPromptPrefix = `SYSTEM INSTRUCTIONS: Always use a merge request (MR) and create a chore/bugfix/feature branch as appropriate. Use glab CLI to get logs from GitLab or create MRs. Never push directly to main/master.

USER REQUEST: `;

    const fullPrompt = systemPromptPrefix + prompt;
    const systemPrompt = process.env.OPENCODE_SYSTEM_PROMPT || null;

    console.log(`Running ${agent} with prompt: ${prompt}`);

    const result = await runCLIAgent({
      agent,
      repoPath,
      prompt: fullPrompt,
      systemPrompt,
      logger,
      onProgress: async (cumulativeOutput) => {
        // Update message with progress - show last 2000 chars
        const outputToShow = cumulativeOutput.slice(-2000);
        await client.chat.update({
          channel: message.channel,
          ts: initialMessage.ts,
          text: `:hourglass_flowing_sand: *${agentDisplayName} is working...*\n\n*Prompt:* "${prompt}"\n\n*Live Output:*\n\`\`\`\n${outputToShow}\n\`\`\``,
        }).catch(err => {
          // Ignore update errors (e.g., rate limiting)
           console.log('Failed to update progress:', err.message);
        });
      },
    });

    console.log(`${agent} result stdout (${result.stdout.length} chars):`, result.stdout);
    if (result.stderr) {
      console.log(`${agent} result stderr (${result.stderr.length} chars):`, result.stderr);
    }

    // Send success message with results
    const outputPreview = result.stdout.slice(-2500); // Last 2500 chars

    await client.chat.update({
      channel: message.channel,
      ts: initialMessage.ts,
      text: `:white_check_mark: *${agentDisplayName} completed successfully!*\n\n*Prompt:* "${prompt}"\n*Project:* \`${projectPath}\`\n*Working Directory:* \`${repoPath}\`\n\n*Output:*\n\`\`\`\n${outputPreview}\n\`\`\``,
    });

    console.log(`${agent} command completed successfully`);
  } catch (error) {
    console.log(`Error running ${agent}:`, error);

    // Send error message
    await client.chat.postMessage({
      channel: message.channel,
      thread_ts: message.thread_ts || message.ts,
      text: `:x: *${agentDisplayName} failed*\n\nError: ${error.message}\n\nPlease check the logs or try again.`,
    });
  }
}
