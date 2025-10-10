import { App } from '@slack/bolt';
import dotenv from 'dotenv';
import { handlePipelineFailure } from './handlers/pipelineHandler.js';
import {
  handleCreateIssue,
  handleCloseIssue,
  handleListIssues,
  handleGetIssue,
} from './handlers/issueHandler.js';
import { handleRunOpenCode } from './handlers/opencodeHandler.js';
import { parseGitLabMessage, parseIssueCommand, parseOpenCodeCommand } from './utils/messageParser.js';
import { parseNaturalLanguage, convertLLMToCommand, generateNaturalResponse } from './utils/llmClient.js';

dotenv.config();

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  signingSecret: process.env.SLACK_SIGNING_SECRET,
  socketMode: true,
  appToken: process.env.SLACK_APP_TOKEN,
  logLevel: process.env.LOG_LEVEL || 'INFO',
});

// Listen for messages in the monitored channel and DMs
app.message(async ({ message, client, logger }) => {
  try {
    console.log('📨 RAW MESSAGE RECEIVED:', JSON.stringify(message, null, 2));

    // Check if message is a DM (channel_type is 'im')
    const isDM = message.channel_type === 'im';

    // Skip bot messages to avoid loops
    if (message.subtype === 'bot_message' || message.bot_id) {
      console.log('⏭️  Skipping bot message');
      return;
    }

    // Skip message edits and changes
    if (message.subtype === 'message_changed' || message.subtype === 'message_deleted') {
      console.log('⏭️  Skipping message edit/change');
      return;
    }

    // Skip messages without text
    if (!message.text) {
      console.log('⏭️  Skipping message without text');
      return;
    }

    // Skip threaded replies in channels (but allow in DMs)
    if (message.thread_ts && !isDM) {
      console.log('⏭️  Skipping thread in channel');
      return;
    }

    // Only process messages from the configured channel or DMs
    if (!isDM && message.channel !== process.env.SLACK_CHANNEL_ID) {
      console.log(`⏭️  Skipping message from channel ${message.channel} (monitoring ${process.env.SLACK_CHANNEL_ID})`);
      return;
    }

    console.log(`Received message in channel: ${message.text}`);

    // Try natural language parsing first (if LLM is enabled)
    // BUT skip LLM if user specifies a specific agent (claude, fosscode, opencode, cursor-agent)
    // so the regex parser can correctly extract the agent name
    let commandParsed = null;
    const hasSpecificAgent = /\b(claude|fosscode|opencode|cursor-agent)\b/i.test(message.text);
    const llmParsed = hasSpecificAgent ? null : await parseNaturalLanguage(message.text);

    if (llmParsed) {
      const converted = convertLLMToCommand(llmParsed);

      if (converted?.type === 'clarify') {
        // LLM needs clarification
        await client.chat.postMessage({
          channel: message.channel,
          thread_ts: message.ts,
          text: `❓ ${converted.message}\n\nExample: \`list issues in mygroup/myproject\``,
        });
        return;
      }

      commandParsed = converted;
    }

    // Fallback to regex parsing if LLM didn't parse or is disabled
    if (!commandParsed) {
      // Parse message to detect OpenCode commands first
      const opencodeCommand = parseOpenCodeCommand(message.text);

      if (opencodeCommand) {
        commandParsed = { type: 'run_opencode', command: opencodeCommand };
      } else {
        // Parse message to detect issue commands
        const issueCommand = parseIssueCommand(message.text);

        if (issueCommand) {
          commandParsed = { type: 'issue', command: issueCommand };
        } else {
          // Parse message to detect GitLab pipeline failure
          const pipelineInfo = parseGitLabMessage(message.text);

          if (pipelineInfo) {
            commandParsed = { type: 'pipeline', command: pipelineInfo };
          }
        }
      }
    }

    // Handle parsed command
    if (commandParsed) {
      console.log(`Command detected (${commandParsed.type}):`, commandParsed.command);

      // React to message to show we're processing it
      await client.reactions.add({
        channel: message.channel,
        timestamp: message.ts,
        name: 'robot_face',
      });

      if (commandParsed.type === 'run_opencode') {
        handleRunOpenCode(commandParsed.command, message, client, logger).catch((error) => {
          logger.error('Error handling OpenCode command:', error);
        });
      } else if (commandParsed.type === 'issue') {
        const issueCommand = commandParsed.command;
        const handler = {
          create: handleCreateIssue,
          close: handleCloseIssue,
          list: handleListIssues,
          view: handleGetIssue,
        }[issueCommand.action];

        if (handler) {
          handler(issueCommand, message, client, logger).catch((error) => {
            logger.error(`Error handling issue ${issueCommand.action}:`, error);
          });
        }
      } else if (commandParsed.type === 'pipeline') {
        handlePipelineFailure(commandParsed.command, message, client, logger).catch((error) => {
          logger.error('Error handling pipeline failure:', error);
        });
      }
    } else {
      // No command detected - respond in natural language
      console.log('No command detected, generating natural language response');

      const naturalResponse = await generateNaturalResponse(message.text);

      if (naturalResponse) {
        await client.chat.postMessage({
          channel: message.channel,
          thread_ts: isDM ? undefined : message.ts,
          text: naturalResponse,
        });
      } else {
        // Fallback if LLM fails
        await client.chat.postMessage({
          channel: message.channel,
          thread_ts: isDM ? undefined : message.ts,
          text: "Hi! I'm a GitLab assistant. I can help you list, create, and close issues. Try saying 'list issues in owner/repo' or ask me what I can do!",
        });
      }
    }
  } catch (error) {
    console.log('Error processing message:', error);
  }
});

// Handle app mentions
app.event('app_mention', async ({ event, client, logger }) => {
  try {
    await client.chat.postMessage({
      channel: event.channel,
      thread_ts: event.ts,
      text: `Hi! I'm monitoring this channel for GitLab pipeline failures. When I detect a failed pipeline, I'll automatically try to fix it using ${process.env.CLI_AGENT || 'claude'}.`,
    });
  } catch (error) {
    console.log('Error responding to mention:', error);
  }
});

(async () => {
  await app.start();
  console.log('⚡️ GitLab Slack Agent is running!');
  console.log(`📡 Monitoring channel: ${process.env.SLACK_CHANNEL_ID}`);
  console.log(`🤖 Using CLI agent: ${process.env.CLI_AGENT || 'claude'}`);

  // Startup DM disabled to prevent spam during development
  // if (process.env.SLACK_ADMIN_USER_ID) {
  //   try {
  //     await app.client.chat.postMessage({
  //       channel: process.env.SLACK_ADMIN_USER_ID,
  //       text: `⚡️ GitLab Slack Agent is now online!\n\n📡 Monitoring channel: <#${process.env.SLACK_CHANNEL_ID}>\n🤖 Using CLI agent: *${process.env.CLI_AGENT || 'fosscode'}*`,
  //     });
  //     console.log('✅ Startup DM sent to admin');
  //   } catch (error) {
  //     console.error('Failed to send startup DM:', error);
  //   }
  // }
})();
