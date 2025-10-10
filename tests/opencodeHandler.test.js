import { describe, it, expect, beforeEach } from '@jest/globals';
import { jest } from '@jest/globals';

// Mock dependencies
const mockRunCLIAgent = jest.fn();
const mockGetRepoPath = jest.fn();
const mockEnsureRepoCloned = jest.fn();

jest.unstable_mockModule('../src/agents/cliAgent.js', () => ({
  runCLIAgent: mockRunCLIAgent,
}));

jest.unstable_mockModule('../src/utils/gitlab.js', () => ({
  getRepoPath: mockGetRepoPath,
  ensureRepoCloned: mockEnsureRepoCloned,
}));

jest.resetModules();

// Import after mocking
import { handleRunOpenCode } from '../src/handlers/opencodeHandler.js';

describe.skip('handleRunOpenCode', () => {
  let mockClient;
  let mockLogger;
  let mockMessage;
  let mockSlackMessage;

  beforeEach(() => {
    // Reset mocks
    jest.clearAllMocks();
    jest.useFakeTimers();

    mockClient = {
      chat: {
        postMessage: jest.fn().mockResolvedValue({ ts: '1234567890.123456' }),
        update: jest.fn().mockResolvedValue({}),
      },
      reactions: {
        add: jest.fn().mockResolvedValue({}),
      },
    };

    // Mock logger
    mockLogger = {
      info: jest.fn(),
      error: jest.fn(),
      warn: jest.fn(),
    };

    // Mock Slack message
    mockSlackMessage = {};

    // Mock command
    mockMessage = {
      channel: 'C12345678',
      ts: '1234567890.123456',
      thread_ts: undefined,
    };

    // Default mocks
    mockGetRepoPath.mockReturnValue('/tmp/repos/test/project');
    mockEnsureRepoCloned.mockResolvedValue(undefined);
    mockRunCLIAgent.mockResolvedValue({
      success: true,
      stdout: 'Agent output',
      stderr: '',
    });
  });

  describe('Agent Selection', () => {
    it('should use fosscode agent when requested', async () => {
      const command = {
        projectPath: 'test/project',
        prompt: 'Fix the bug',
        agent: 'fosscode',
      };

      mockEnsureRepoCloned.mockResolvedValue();

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      expect(mockRunCLIAgent).toHaveBeenCalledWith(
        expect.objectContaining({
          agent: 'fosscode',
          prompt: 'Fix the bug',
        })
      );
    });

    it('should use claude agent when requested', async () => {
      const command = {
        projectPath: 'test/project',
        prompt: 'Analyze code',
        agent: 'claude',
      };

      mockEnsureRepoCloned.mockResolvedValue();

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      expect(mockRunCLIAgent).toHaveBeenCalledWith(
        expect.objectContaining({
          agent: 'claude',
        })
      );
    });

    it('should use opencode agent when requested', async () => {
      const command = {
        projectPath: 'test/project',
        prompt: 'Run tests',
        agent: 'opencode',
      };

      mockEnsureRepoCloned.mockResolvedValue();

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      expect(mockRunCLIAgent).toHaveBeenCalledWith(
        expect.objectContaining({
          agent: 'opencode',
        })
      );
    });

    it('should use cursor-agent when requested', async () => {
      const command = {
        projectPath: 'test/project',
        prompt: 'Check files',
        agent: 'cursor-agent',
      };

      mockEnsureRepoCloned.mockResolvedValue();

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      expect(mockRunCLIAgent).toHaveBeenCalledWith(
        expect.objectContaining({
          agent: 'cursor-agent',
        })
      );
    });

    it('should use CLI_AGENT from env when agent is "ai"', async () => {
      process.env.CLI_AGENT = 'claude';

      const command = {
        projectPath: 'test/project',
        prompt: 'Test',
        agent: 'ai',
      };

      mockEnsureRepoCloned.mockResolvedValue();

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      expect(mockRunCLIAgent).toHaveBeenCalledWith(
        expect.objectContaining({
          agent: 'claude',
        })
      );
    });

    it('should default to fosscode when no agent specified', async () => {
      delete process.env.CLI_AGENT;

      const command = {
        projectPath: 'test/project',
        prompt: 'Test',
      };

      mockEnsureRepoCloned.mockResolvedValue();

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      expect(mockRunCLIAgent).toHaveBeenCalledWith(
        expect.objectContaining({
          agent: 'fosscode',
        })
      );
    });

    it('should use env CLI_AGENT when no agent specified in command', async () => {
      process.env.CLI_AGENT = 'opencode';

      const command = {
        projectPath: 'test/project',
        prompt: 'Test',
      };

      mockEnsureRepoCloned.mockResolvedValue();

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      expect(mockRunCLIAgent).toHaveBeenCalledWith(
        expect.objectContaining({
          agent: 'opencode',
        })
      );
    });
  });

  describe('Repository Handling', () => {
    it('should use custom repo path when CUSTOM_REPO_PATH is set', async () => {
      process.env.CUSTOM_REPO_PATH = '/custom/path';
      mockGetRepoPath.mockReturnValue('/custom/path');

      const command = {
        projectPath: 'test/project',
        prompt: 'Test',
        agent: 'fosscode',
      };

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      expect(mockEnsureRepoCloned).not.toHaveBeenCalled();
      expect(mockRunCLIAgent).toHaveBeenCalledWith(
        expect.objectContaining({
          repoPath: '/custom/path',
        })
      );

      delete process.env.CUSTOM_REPO_PATH;
    });

    it('should clone repo when CUSTOM_REPO_PATH is not set', async () => {
      delete process.env.CUSTOM_REPO_PATH;

      const command = {
        projectPath: 'mygroup/myproject',
        prompt: 'Test',
        agent: 'fosscode',
      };

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      expect(mockEnsureRepoCloned).toHaveBeenCalledWith(
        'mygroup/myproject',
        mockLogger
      );
    });

    it('should handle repo clone failure gracefully', async () => {
      mockEnsureRepoCloned.mockRejectedValue(new Error('Clone failed'));

      const command = {
        projectPath: 'test/project',
        prompt: 'Test',
        agent: 'fosscode',
      };

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      // Should still run the agent even if clone fails
      expect(mockRunCLIAgent).toHaveBeenCalled();
    });
  });

  describe('Slack Messaging', () => {
    it('should post initial message with agent name and prompt', async () => {
      const command = {
        projectPath: 'test/project',
        prompt: 'Fix the authentication bug',
        agent: 'claude',
      };

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      expect(mockClient.chat.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'C12345678',
          text: expect.stringContaining('claude'),
          text: expect.stringContaining('Fix the authentication bug'),
        })
      );
    });

    it('should update message on successful completion', async () => {
      mockRunCLIAgent.mockResolvedValue({
        success: true,
        stdout: 'Successfully fixed the issue',
        stderr: '',
      });

      const command = {
        projectPath: 'test/project',
        prompt: 'Fix bug',
        agent: 'fosscode',
      };

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      expect(mockClient.chat.update).toHaveBeenCalledWith(
        expect.objectContaining({
          text: expect.stringContaining('completed successfully'),
          text: expect.stringContaining('Successfully fixed the issue'),
        })
      );
    });

    it('should post error message on agent failure', async () => {
      mockRunCLIAgent.mockRejectedValue(new Error('Agent crashed'));

      const command = {
        projectPath: 'test/project',
        prompt: 'Test',
        agent: 'opencode',
      };

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      expect(mockClient.chat.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          text: expect.stringContaining('failed'),
          text: expect.stringContaining('Agent crashed'),
        })
      );
    });

    it('should use thread_ts if message is in thread', async () => {
      mockMessage.thread_ts = '1234567890.111111';

      const command = {
        projectPath: 'test/project',
        prompt: 'Test',
        agent: 'fosscode',
      };

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      expect(mockClient.chat.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          thread_ts: '1234567890.111111',
        })
      );
    });

    it('should truncate long output to last 2500 chars in final message', async () => {
      const longOutput = 'x'.repeat(5000);
      mockRunCLIAgent.mockResolvedValue({
        success: true,
        stdout: longOutput,
        stderr: '',
      });

      const command = {
        projectPath: 'test/project',
        prompt: 'Test',
        agent: 'fosscode',
      };

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      const updateCall = mockClient.chat.update.mock.calls[0][0];
      const outputInMessage = updateCall.text.match(/```\n([\s\S]*?)\n```/)?.[1];

      expect(outputInMessage?.length).toBeLessThanOrEqual(2500);
    });
  });

  describe('Progress Updates', () => {
    it('should update message with live output during execution', async () => {
      let capturedOnProgress;

      mockRunCLIAgent.mockImplementation(async (config) => {
        capturedOnProgress = config.onProgress;
        await capturedOnProgress('Initializing...\n');
        await capturedOnProgress('Processing files...\n');
        return { success: true, stdout: 'Done', stderr: '' };
      });

      const command = {
        projectPath: 'test/project',
        prompt: 'Test',
        agent: 'fosscode',
      };

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      // Should have called update for progress
      expect(mockClient.chat.update).toHaveBeenCalled();
      const progressCall = mockClient.chat.update.mock.calls.find((call) =>
        call[0].text.includes('is working')
      );

      expect(progressCall).toBeTruthy();
    });

    it('should handle progress update errors gracefully', async () => {
      mockClient.chat.update.mockRejectedValue(new Error('Rate limited'));

      let capturedOnProgress;
      mockRunCLIAgent.mockImplementation(async (config) => {
        capturedOnProgress = config.onProgress;
        await capturedOnProgress('Update');
        return { success: true, stdout: 'Done', stderr: '' };
      });

      const command = {
        projectPath: 'test/project',
        prompt: 'Test',
        agent: 'fosscode',
      };

      // Should not throw
      await expect(
        handleRunOpenCode(command, mockMessage, mockClient, mockLogger)
      ).resolves.not.toThrow();
    });

    it('should show last 2000 chars in progress updates', async () => {
      let capturedOnProgress;
      const longOutput = 'y'.repeat(5000);

      mockRunCLIAgent.mockImplementation(async (config) => {
        capturedOnProgress = config.onProgress;
        await capturedOnProgress(longOutput);
        return { success: true, stdout: 'Done', stderr: '' };
      });

      const command = {
        projectPath: 'test/project',
        prompt: 'Test',
        agent: 'fosscode',
      };

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      const progressCall = mockClient.chat.update.mock.calls.find((call) =>
        call[0].text.includes('is working')
      );

      const outputInProgress = progressCall?.[0].text.match(/```\n([\s\S]*?)\n```/)?.[1];
      expect(outputInProgress?.length).toBeLessThanOrEqual(2000);
    });
  });

  describe('System Prompt', () => {
    it('should pass OPENCODE_SYSTEM_PROMPT to agent if set', async () => {
      process.env.OPENCODE_SYSTEM_PROMPT = 'You are a helpful assistant';

      const command = {
        projectPath: 'test/project',
        prompt: 'Test',
        agent: 'opencode',
      };

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      expect(mockRunCLIAgent).toHaveBeenCalledWith(
        expect.objectContaining({
          systemPrompt: 'You are a helpful assistant',
        })
      );

      delete process.env.OPENCODE_SYSTEM_PROMPT;
    });

    it('should pass null system prompt if not set', async () => {
      delete process.env.OPENCODE_SYSTEM_PROMPT;

      const command = {
        projectPath: 'test/project',
        prompt: 'Test',
        agent: 'fosscode',
      };

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      expect(mockRunCLIAgent).toHaveBeenCalledWith(
        expect.objectContaining({
          systemPrompt: null,
        })
      );
    });
  });

  describe('Console Output', () => {
    it('should log agent execution details to console', async () => {
      const consoleSpy = jest.spyOn(console, 'log');

      mockRunCLIAgent.mockResolvedValue({
        success: true,
        stdout: 'Output here',
        stderr: 'Warning here',
      });

      const command = {
        projectPath: 'test/project',
        prompt: 'Test command',
        agent: 'claude',
      };

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('Running claude')
      );
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('claude result stdout')
      );

      consoleSpy.mockRestore();
    });

    it('should log stderr if present', async () => {
      const consoleSpy = jest.spyOn(console, 'log');

      mockRunCLIAgent.mockResolvedValue({
        success: true,
        stdout: 'Output',
        stderr: 'Some warnings',
      });

      const command = {
        projectPath: 'test/project',
        prompt: 'Test',
        agent: 'fosscode',
      };

      await handleRunOpenCode(command, mockSlackMessage, mockClient, mockLogger);

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('stderr')
      );

      consoleSpy.mockRestore();
    });
  });
});
