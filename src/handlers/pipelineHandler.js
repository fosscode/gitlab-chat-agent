import {
  getPipelineInfo,
  getFailedJobs,
  getJobLogs,
  cloneOrUpdateRepo,
  getPipelineCommit,
} from '../utils/gitlab.js';
import { runCLIAgent, createFixPrompt } from '../agents/cliAgent.js';

/**
 * Main handler for pipeline failures
 */
export async function handlePipelineFailure(pipelineInfo, message, client, logger) {
  const { pipelineId, projectPath } = pipelineInfo;

  try {
    // Post initial message
    const initialMessage = await client.chat.postMessage({
      channel: message.channel,
      thread_ts: message.ts,
      text: `🔍 Investigating pipeline #${pipelineId} in \`${projectPath}\`...`,
    });

    // Fetch pipeline details
    logger.info(`Fetching pipeline info for ${pipelineId}`);
    const failedJobs = await getFailedJobs(projectPath, pipelineId);

    if (!failedJobs || failedJobs.length === 0) {
      await client.chat.update({
        channel: message.channel,
        ts: initialMessage.ts,
        text: `ℹ️ No failed jobs found in pipeline #${pipelineId}. It may have been retried or fixed already.`,
      });
      return;
    }

    // Update with found jobs
    await client.chat.update({
      channel: message.channel,
      ts: initialMessage.ts,
      text: `🔍 Found ${failedJobs.length} failed job(s) in pipeline #${pipelineId}. Fetching logs...`,
    });

    // Fetch logs for each failed job
    logger.info(`Fetching logs for ${failedJobs.length} failed jobs`);
    const jobLogs = await Promise.all(
      failedJobs.map(job => getJobLogs(projectPath, job.id).catch(err => {
        logger.warn(`Failed to fetch logs for job ${job.id}:`, err);
        return `Error fetching logs: ${err.message}`;
      }))
    );

    // Clone or update repository
    const basePath = process.env.REPO_BASE_PATH || '/tmp/gitlab-repos';
    logger.info(`Cloning/updating repo to ${basePath}/${projectPath}`);

    await client.chat.update({
      channel: message.channel,
      ts: initialMessage.ts,
      text: `📦 Cloning repository and preparing fix environment...`,
    });

    const repoPath = await cloneOrUpdateRepo(projectPath, basePath);

    // Checkout the commit that failed
    const commitSha = await getPipelineCommit(projectPath, pipelineId);
    if (commitSha) {
      const { exec } = await import('child_process');
      const { promisify } = await import('util');
      const execAsync = promisify(exec);

      try {
        await execAsync(`cd ${repoPath} && git checkout ${commitSha}`);
        logger.info(`Checked out commit ${commitSha}`);
      } catch (error) {
        logger.warn(`Failed to checkout commit ${commitSha}:`, error);
      }
    }

    // Create prompt for AI agent
    const prompt = await createFixPrompt(
      { pipelineId, projectPath },
      failedJobs,
      jobLogs
    );

    // Update message
    await client.chat.update({
      channel: message.channel,
      ts: initialMessage.ts,
      text: `🤖 Starting ${process.env.CLI_AGENT || 'claude'} to fix the issues...\n\nFailed jobs:\n${failedJobs.map(j => `• ${j.name}`).join('\n')}`,
    });

    // Run the CLI agent
    const agent = process.env.CLI_AGENT || 'claude';
    const systemPrompt = process.env.OPENCODE_SYSTEM_PROMPT || null;
    logger.info(`Running ${agent} agent in ${repoPath}`);

    // Add system prompt prefix to guide agent behavior
    const systemPromptPrefix = `SYSTEM INSTRUCTIONS: Always use a merge request (MR) and create a chore/bugfix/feature branch as appropriate. Use glab CLI to get logs from GitLab or create MRs. Never push directly to main/master.

USER REQUEST: `;
    const fullPrompt = systemPromptPrefix + prompt;

    const result = await runCLIAgent({
      agent,
      repoPath,
      prompt: fullPrompt,
      systemPrompt: agent === 'opencode' ? systemPrompt : null,
      logger,
      onProgress: (output) => {
        // Optionally send progress updates to Slack
        logger.info(`Agent progress: ${output.slice(0, 100)}...`);
      },
    });

    // Parse the result
    const { stdout } = result;
    const isFixed = stdout.includes('FIXED:');
    const cannotFix = stdout.includes('CANNOT_FIX:');

    if (isFixed) {
      const fixDescription = stdout.match(/FIXED:\s*(.+)/)?.[1] || 'Issue fixed';
      await client.chat.postMessage({
        channel: message.channel,
        thread_ts: message.ts,
        text: `✅ *Pipeline Fixed!*\n\n${fixDescription}\n\nCheck the repository for the new merge request.`,
      });

      // Add success reaction
      await client.reactions.add({
        channel: message.channel,
        timestamp: message.ts,
        name: 'white_check_mark',
      });
    } else if (cannotFix) {
      const reason = stdout.match(/CANNOT_FIX:\s*(.+)/s)?.[1] || 'Unknown reason';
      await client.chat.postMessage({
        channel: message.channel,
        thread_ts: message.ts,
        text: `⚠️ *Cannot Auto-Fix*\n\nThe AI agent analyzed the failure but cannot fix it automatically:\n\n${reason}`,
      });

      // Add warning reaction
      await client.reactions.add({
        channel: message.channel,
        timestamp: message.ts,
        name: 'warning',
      });
    } else {
      // Agent completed but didn't give clear status
      await client.chat.postMessage({
        channel: message.channel,
        thread_ts: message.ts,
        text: `🤔 *Agent Completed*\n\nThe agent finished processing but didn't provide a clear fix status. Check the repository and logs.\n\nLast output:\n\`\`\`\n${stdout.slice(-500)}\n\`\`\``,
      });
    }
  } catch (error) {
    logger.error('Error in pipeline handler:', error);

    await client.chat.postMessage({
      channel: message.channel,
      thread_ts: message.ts,
      text: `❌ *Error processing pipeline failure:*\n\`\`\`\n${error.message}\n\`\`\``,
    });

    // Add X reaction
    await client.reactions.add({
      channel: message.channel,
      timestamp: message.ts,
      name: 'x',
    }).catch(() => {}); // Ignore if already reacted
  }
}
