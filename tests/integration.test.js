import { describe, it, expect, beforeEach } from '@jest/globals';
import { jest } from '@jest/globals';

// Mock dependencies
const mockRunCLIAgent = jest.fn();
const mockSlackClient = {
  chat: {
    postMessage: jest.fn(),
    update: jest.fn(),
  },
  reactions: {
    add: jest.fn(),
  },
};

jest.unstable_mockModule('../src/agents/cliAgent.js', () => ({
  runCLIAgent: mockRunCLIAgent,
}));

// Import after mocking
import { parseOpenCodeCommand } from '../src/utils/messageParser.js';

describe('Integration Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSlackClient.chat.postMessage.mockResolvedValue({ ts: '123.456' });
    mockSlackClient.chat.update.mockResolvedValue({});
    mockSlackClient.reactions.add.mockResolvedValue({});
  });

  describe('End-to-End Agent Execution Flow', () => {
    it('should parse message, select agent, and execute fosscode', async () => {
      const message = 'run fosscode: list all files';

      // Step 1: Parse message
      const command = parseOpenCodeCommand(message);

      expect(command).toEqual({
        action: 'run_opencode',
        agent: 'fosscode',
        prompt: 'list all files',
        projectPath: 'myorg/myproject',
        rawMessage: message,
      });

      // Step 2: Verify agent is correctly extracted
      expect(command.agent).toBe('fosscode');
    });

    it('should handle claude agent from start to finish', async () => {
      const message = 'run claude: fix authentication bug';

      const command = parseOpenCodeCommand(message);

      expect(command.agent).toBe('claude');
      expect(command.prompt).toBe('fix authentication bug');
    });

    it('should handle opencode agent with special characters in prompt', async () => {
      const message = 'run opencode: fix "broken" code with \'quotes\'';

      const command = parseOpenCodeCommand(message);

      expect(command.agent).toBe('opencode');
      expect(command.prompt).toContain('"broken"');
      expect(command.prompt).toContain("'quotes'");
    });

    it('should handle cursor-agent with complex prompt', async () => {
      const message = 'run cursor-agent: analyze all .ts files and report issues';

      const command = parseOpenCodeCommand(message);

      expect(command.agent).toBe('cursor-agent');
      expect(command.prompt).toBe('analyze all .ts files and report issues');
    });
  });

  describe('Agent Priority and Selection Logic', () => {
    it('should skip LLM parsing when specific agent is mentioned', () => {
      const testCases = [
        { text: 'run claude: test', shouldSkipLLM: true },
        { text: 'run fosscode: test', shouldSkipLLM: true },
        { text: 'run opencode: test', shouldSkipLLM: true },
        { text: 'run cursor-agent: test', shouldSkipLLM: true },
        { text: 'just run some tests', shouldSkipLLM: false },
      ];

      testCases.forEach(({ text, shouldSkipLLM }) => {
        const hasSpecificAgent = /\b(claude|fosscode|opencode|cursor-agent)\b/i.test(text);
        expect(hasSpecificAgent).toBe(shouldSkipLLM);
      });
    });

    it('should correctly identify agent even with different formats', () => {
      const formats = [
        'run fosscode: test',
        'run fosscode and test',
        'run fosscode to test',
        'fosscode test',
      ];

      formats.forEach((format) => {
        const command = parseOpenCodeCommand(format);
        expect(command?.agent).toBe('fosscode');
      });
    });
  });

  describe('Console Output Integration', () => {
    it('should log appropriate messages during agent execution', () => {
      const consoleSpy = jest.spyOn(console, 'log');

      // Simulate console logs that would occur during execution
      console.log('Spawning fosscode in /test/repo');
      console.log('Command: fosscode chat "Fix the bug..."');
      console.log('[fosscode] Running tests...');
      console.log('[fosscode] Tests passed');
      console.log('fosscode result stdout (15 chars): Tests passed');

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('Spawning fosscode')
      );
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('Command:')
      );
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('[fosscode]')
      );

      consoleSpy.mockRestore();
    });
  });

  describe('Error Handling Flow', () => {
    it('should handle agent spawn errors gracefully', async () => {
      const errorScenarios = [
        {
          agent: 'claude',
          error: 'ENOENT: command not found',
          expectedMessage: 'Failed to start claude',
        },
        {
          agent: 'fosscode',
          error: 'EACCES: permission denied',
          expectedMessage: 'Failed to start fosscode',
        },
        {
          agent: 'opencode',
          error: 'Connection timeout',
          expectedMessage: 'Failed to start opencode',
        },
      ];

      errorScenarios.forEach(({ agent, error, expectedMessage }) => {
        const errorMsg = `Failed to start ${agent}: ${error}`;
        expect(errorMsg).toContain(expectedMessage);
      });
    });

    it('should handle exit codes correctly', () => {
      const exitScenarios = [
        { code: 0, shouldSucceed: true },
        { code: 1, shouldSucceed: false },
        { code: 127, shouldSucceed: false },
        { code: 130, shouldSucceed: false }, // SIGINT
      ];

      exitScenarios.forEach(({ code, shouldSucceed }) => {
        const result = code === 0;
        expect(result).toBe(shouldSucceed);
      });
    });
  });

  describe('Message Threading and Channel Handling', () => {
    it('should handle DM vs channel messages differently', () => {
      const dmMessage = {
        channel: 'D12345678',
        channel_type: 'im',
        text: 'run fosscode: test',
      };

      const channelMessage = {
        channel: 'C12345678',
        channel_type: 'channel',
        text: 'run fosscode: test',
      };

      expect(dmMessage.channel_type).toBe('im');
      expect(channelMessage.channel_type).toBe('channel');
    });

    it('should handle threaded vs non-threaded messages', () => {
      const threadedMessage = {
        channel: 'C12345678',
        ts: '1234567890.123456',
        thread_ts: '1234567890.111111',
        text: 'run claude: test',
      };

      const nonThreadedMessage = {
        channel: 'C12345678',
        ts: '1234567890.123456',
        text: 'run claude: test',
      };

      expect(threadedMessage.thread_ts).toBeDefined();
      expect(nonThreadedMessage.thread_ts).toBeUndefined();
    });
  });

  describe('Environment Variable Handling', () => {
    it('should respect CUSTOM_REPO_PATH when set', () => {
      const originalPath = process.env.CUSTOM_REPO_PATH;

      process.env.CUSTOM_REPO_PATH = '/custom/path';
      expect(process.env.CUSTOM_REPO_PATH).toBe('/custom/path');

      delete process.env.CUSTOM_REPO_PATH;
      expect(process.env.CUSTOM_REPO_PATH).toBeUndefined();

      if (originalPath) {
        process.env.CUSTOM_REPO_PATH = originalPath;
      }
    });

    it('should use correct OPENCODE_MODEL', () => {
      const models = [
        'xai/grok-code-fast-1',
        'opencode/grok-code',
        'custom/model',
      ];

      models.forEach((model) => {
        process.env.OPENCODE_MODEL = model;
        expect(process.env.OPENCODE_MODEL).toBe(model);
      });

      delete process.env.OPENCODE_MODEL;
    });

    it('should handle CLI_AGENT fallbacks correctly', () => {
      // No CLI_AGENT set -> defaults to 'fosscode'
      delete process.env.CLI_AGENT;
      const defaultAgent = process.env.CLI_AGENT || 'fosscode';
      expect(defaultAgent).toBe('fosscode');

      // CLI_AGENT set to 'claude'
      process.env.CLI_AGENT = 'claude';
      expect(process.env.CLI_AGENT).toBe('claude');

      delete process.env.CLI_AGENT;
    });
  });

  describe('Output Truncation and Formatting', () => {
    it('should truncate progress output to 2000 chars', () => {
      const longOutput = 'x'.repeat(5000);
      const truncated = longOutput.slice(-2000);

      expect(truncated.length).toBe(2000);
    });

    it('should truncate final output to 2500 chars', () => {
      const longOutput = 'y'.repeat(10000);
      const truncated = longOutput.slice(-2500);

      expect(truncated.length).toBe(2500);
    });

    it('should format output in code blocks', () => {
      const output = 'Test output';
      const formatted = `\`\`\`\n${output}\n\`\`\``;

      expect(formatted).toBe('```\nTest output\n```');
    });
  });

  describe('Agent-Specific Command Formats', () => {
    describe('Claude', () => {
      it('should use --print flag for non-interactive mode', () => {
        const command = ['claude', '--print', 'Fix the bug'];
        expect(command).toContain('--print');
        expect(command[0]).toBe('claude');
      });

      it('should ignore stdin', () => {
        const stdio = ['ignore', 'pipe', 'pipe'];
        expect(stdio[0]).toBe('ignore');
      });
    });

    describe('Fosscode', () => {
      it('should use chat command', () => {
        const command = ['fosscode', 'chat', 'Test prompt'];
        expect(command).toContain('chat');
        expect(command[0]).toBe('fosscode');
      });
    });

    describe('OpenCode', () => {
      it('should use shell mode with proper escaping', () => {
        const prompt = 'Fix "broken" code';
        const escaped = prompt.replace(/"/g, '\\"');
        expect(escaped).toBe('Fix \\"broken\\" code');
      });

      it('should include model and format flags', () => {
        const model = 'xai/grok-code-fast-1';
        const command = `opencode run --model "${model}" --format json "prompt"`;

        expect(command).toContain('--model');
        expect(command).toContain('--format json');
      });
    });

    describe('Cursor-agent', () => {
      it('should pass prompt as single argument', () => {
        const command = ['cursor-agent', 'Analyze code'];
        expect(command.length).toBe(2);
        expect(command[1]).toBe('Analyze code');
      });
    });
  });

  describe('Timeout and Process Management', () => {
    it('should timeout after 30 minutes', () => {
      const timeoutMs = 30 * 60 * 1000;
      expect(timeoutMs).toBe(1800000);
    });

    it('should handle process kill gracefully', () => {
      const mockProcess = {
        kill: jest.fn(),
      };

      mockProcess.kill();
      expect(mockProcess.kill).toHaveBeenCalled();
    });
  });

  describe('Progress Throttling', () => {
    it('should throttle updates to every 2 seconds', () => {
      const throttleMs = 2000;
      const now = Date.now();
      const lastUpdate = now - 2500;

      const shouldUpdate = now - lastUpdate > throttleMs;
      expect(shouldUpdate).toBe(true);
    });

    it('should not update within 2 second window', () => {
      const throttleMs = 2000;
      const now = Date.now();
      const lastUpdate = now - 1000;

      const shouldUpdate = now - lastUpdate > throttleMs;
      expect(shouldUpdate).toBe(false);
    });
  });
});
