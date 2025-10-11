import { createIssue, closeIssue, getIssue, listIssues, commentOnIssue } from '../utils/gitlab.js';
import { runCLIAgent } from '../agents/cliAgent.js';

/**
 * Handles creating a new GitLab issue
 */
export async function handleCreateIssue(issueInfo, message, client, logger) {
  const { projectPath, title, description } = issueInfo;

  try {
    // Post initial message
    const initialMessage = await client.chat.postMessage({
      channel: message.channel,
      thread_ts: message.ts,
      text: `📝 Creating issue in \`${projectPath}\`...`,
    });

    // Create the issue
    const result = await createIssue(projectPath, title, description || '');

    if (result.success && result.issueNumber) {
      // Add a comment to the issue
      try {
        await commentOnIssue(projectPath, result.issueNumber, `📝 **Issue created via Slack**\n\nThis issue was created through a Slack command.\n\n*Requested by:* <@${message.user}>`);
        logger.info(`Added comment to issue #${result.issueNumber}`);
      } catch (commentError) {
        logger.warn(`Failed to comment on issue #${result.issueNumber}:`, commentError);
      }

      await client.chat.update({
        channel: message.channel,
        ts: initialMessage.ts,
        text: `✅ Created issue #${result.issueNumber} in \`${projectPath}\`\n\n*Title:* ${title}`,
      });

      // Add checkmark reaction
      await client.reactions.add({
        channel: message.channel,
        timestamp: message.ts,
        name: 'white_check_mark',
      });
    } else {
      await client.chat.update({
        channel: message.channel,
        ts: initialMessage.ts,
        text: `⚠️ Issue created but couldn't extract issue number\n\n${result.output}`,
      });
    }
  } catch (error) {
    logger.error('Error creating issue:', error);

    await client.chat.postMessage({
      channel: message.channel,
      thread_ts: message.ts,
      text: `❌ *Error creating issue:*\n\`\`\`\n${error.message}\n\`\`\``,
    });
  }
}

/**
 * Handles closing a GitLab issue
 */
export async function handleCloseIssue(issueInfo, message, client, logger) {
  const { projectPath, issueNumber, comment } = issueInfo;

  try {
    // Post initial message
    const initialMessage = await client.chat.postMessage({
      channel: message.channel,
      thread_ts: message.ts,
      text: `🔒 Closing issue #${issueNumber} in \`${projectPath}\`...`,
    });

    // Close the issue
    const result = await closeIssue(projectPath, issueNumber, comment || '');

    if (result.success) {
      await client.chat.update({
        channel: message.channel,
        ts: initialMessage.ts,
        text: `✅ Closed issue #${issueNumber} in \`${projectPath}\`${comment ? `\n\n*Comment:* ${comment}` : ''}`,
      });

      // Add checkmark reaction
      await client.reactions.add({
        channel: message.channel,
        timestamp: message.ts,
        name: 'white_check_mark',
      });
    }
  } catch (error) {
    logger.error('Error closing issue:', error);

    await client.chat.postMessage({
      channel: message.channel,
      thread_ts: message.ts,
      text: `❌ *Error closing issue:*\n\`\`\`\n${error.message}\n\`\`\``,
    });
  }
}

/**
 * Handles listing GitLab issues
 */
export async function handleListIssues(issueInfo, message, client, logger) {
  const { projectPath, state } = issueInfo;

  try {
    // Post initial message
    const initialMessage = await client.chat.postMessage({
      channel: message.channel,
      thread_ts: message.ts,
      text: `📋 Fetching ${state || 'opened'} issues from \`${projectPath}\`...`,
    });

    // List issues
    const issues = await listIssues(projectPath, state || 'opened');

    if (issues.length === 0) {
      await client.chat.update({
        channel: message.channel,
        ts: initialMessage.ts,
        text: `ℹ️ No ${state || 'opened'} issues found in \`${projectPath}\``,
      });
      return;
    }

    // Format issues list
    const issuesList = issues.slice(0, 10).map(issue =>
      `• #${issue.iid || issue.number}: ${issue.title}${issue.state === 'closed' ? ' (closed)' : ''}`
    ).join('\n');

    const moreText = issues.length > 10 ? `\n\n_...and ${issues.length - 10} more_` : '';

    await client.chat.update({
      channel: message.channel,
      ts: initialMessage.ts,
      text: `📋 *${state || 'Opened'} issues in \`${projectPath}\`:*\n\n${issuesList}${moreText}`,
    });
  } catch (error) {
    logger.error('Error listing issues:', error);

    await client.chat.postMessage({
      channel: message.channel,
      thread_ts: message.ts,
      text: `❌ *Error listing issues:*\n\`\`\`\n${error.message}\n\`\`\``,
    });
  }
}

/**
 * Handles getting details about a specific issue
 */
export async function handleGetIssue(issueInfo, message, client, logger) {
  const { projectPath, issueNumber } = issueInfo;

  try {
    // Post initial message
    const initialMessage = await client.chat.postMessage({
      channel: message.channel,
      thread_ts: message.ts,
      text: `🔍 Fetching issue #${issueNumber} from \`${projectPath}\`...`,
    });

    // Get issue details
    const issue = await getIssue(projectPath, issueNumber);

    const description = issue.description ?
      `\n\n*Description:*\n${issue.description.slice(0, 500)}${issue.description.length > 500 ? '...' : ''}` : '';

    await client.chat.update({
      channel: message.channel,
      ts: initialMessage.ts,
      text: `📄 *Issue #${issue.iid || issue.number}*\n\n*Title:* ${issue.title}\n*State:* ${issue.state}\n*Author:* ${issue.author?.name || 'Unknown'}${description}`,
    });
  } catch (error) {
    logger.error('Error fetching issue:', error);

    await client.chat.postMessage({
      channel: message.channel,
      thread_ts: message.ts,
      text: `❌ *Error fetching issue:*\n\`\`\`\n${error.message}\n\`\`\``,
    });
  }
}
