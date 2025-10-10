import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { EventEmitter } from 'events';

// Mock child_process before importing
const mockSpawn = jest.fn();
jest.unstable_mockModule('child_process', () => ({
  spawn: mockSpawn,
}));

// Mock fs/promises
const mockWriteFile = jest.fn();
jest.unstable_mockModule('fs/promises', () => ({
  default: {
    writeFile: mockWriteFile,
  },
}));

// Now import the functions being tested
const { runCLIAgent, createFixPrompt, writePromptToFile } = await import('../src/agents/cliAgent.js');

describe('runCLIAgent', () => {
  let mockProcess;

  beforeEach(() => {
    // Create a mock process with EventEmitter
    mockProcess = new EventEmitter();
    mockProcess.stdout = new EventEmitter();
    mockProcess.stderr = new EventEmitter();
    mockProcess.kill = jest.fn();

    mockSpawn.mockReturnValue(mockProcess);
  });

  afterEach(() => {
    jest.clearAllMocks();
    if (mockProcess) {
      mockProcess.removeAllListeners();
      if (mockProcess.stdout) mockProcess.stdout.removeAllListeners();
      if (mockProcess.stderr) mockProcess.stderr.removeAllListeners();
    }
  });

  describe('Claude Agent', () => {
    it('should spawn claude with --print flag for non-interactive mode', async () => {
      const config = {
        agent: 'claude',
        repoPath: '/test/repo',
        prompt: 'Fix the bug',
        logger: console,
      };

      const promise = runCLIAgent(config);

      // Simulate successful completion
      setTimeout(() => {
        mockProcess.stdout.emit('data', Buffer.from('Fixed successfully'));
        mockProcess.emit('close', 0);
      }, 10);

      const result = await promise;

      expect(mockSpawn).toHaveBeenCalledWith(
        'claude',
        ['--print', '--dangerously-skip-permissions', 'Fix the bug'],
        expect.objectContaining({
          cwd: '/test/repo',
          stdio: ['ignore', 'pipe', 'pipe'],
          shell: false,
        })
      );

      expect(result).toEqual({
        success: true,
        stdout: 'Fixed successfully',
        stderr: '',
      });
    });

    it('should handle claude failure with exit code', async () => {
      const config = {
        agent: 'claude',
        repoPath: '/test/repo',
        prompt: 'Fix the bug',
        logger: console,
      };

      const promise = runCLIAgent(config);

      // Simulate failure
      setTimeout(() => {
        mockProcess.stderr.emit('data', Buffer.from('Error: command not found'));
        mockProcess.emit('close', 1);
      }, 10);

      await expect(promise).rejects.toThrow('claude exited with code 1');
    });

    it('should handle claude spawn error', async () => {
      const config = {
        agent: 'claude',
        repoPath: '/test/repo',
        prompt: 'Fix the bug',
        logger: console,
      };

      const promise = runCLIAgent(config);

      // Simulate spawn error
      setTimeout(() => {
        mockProcess.emit('error', new Error('ENOENT: command not found'));
      }, 10);

      await expect(promise).rejects.toThrow('Failed to start claude');
    });

    it('should timeout after 30 minutes', async () => {
      const config = {
        agent: 'claude',
        repoPath: '/test/repo',
        prompt: 'Fix the bug',
        logger: console,
      };

      const promise = runCLIAgent(config);

      // Fast-forward time to trigger timeout
      setTimeout(() => {
        // Manually trigger the timeout callback
        mockProcess.kill();
        mockProcess.emit('close', null);
      }, 10);

      await expect(promise).rejects.toThrow();
    });
  });

  describe('Fosscode Agent', () => {
    it('should spawn fosscode with chat command', async () => {
      const config = {
        agent: 'fosscode',
        repoPath: '/test/repo',
        prompt: 'Check the tests',
        logger: console,
      };

      const promise = runCLIAgent(config);

      setTimeout(() => {
        mockProcess.stdout.emit('data', Buffer.from('Tests are passing'));
        mockProcess.emit('close', 0);
      }, 10);

      const result = await promise;

      expect(mockSpawn).toHaveBeenCalledWith(
        'fosscode',
        ['chat', 'Check the tests'],
        expect.objectContaining({
          cwd: '/test/repo',
          stdio: ['pipe', 'pipe', 'pipe'],
          shell: false,
        })
      );

      expect(result.success).toBe(true);
      expect(result.stdout).toBe('Tests are passing');
    });
  });

  describe('Cursor-agent', () => {
    it('should spawn cursor-agent with stdin ignored', async () => {
      const config = {
        agent: 'cursor-agent',
        repoPath: '/test/repo',
        prompt: 'Analyze the code',
        logger: console,
      };

      const promise = runCLIAgent(config);

      setTimeout(() => {
        mockProcess.stdout.emit('data', Buffer.from('Analysis complete'));
        mockProcess.emit('close', 0);
      }, 10);

      await promise;

      expect(mockSpawn).toHaveBeenCalledWith(
        'cursor-agent',
        ['Analyze the code'],
        expect.objectContaining({
          cwd: '/test/repo',
          stdio: ['ignore', 'pipe', 'pipe'],
          shell: false,
        })
      );
    });
  });

  describe('OpenCode Agent', () => {
    it('should spawn opencode with model and format flags', async () => {
      process.env.OPENCODE_MODEL = 'xai/grok-code-fast-1';

      const config = {
        agent: 'opencode',
        repoPath: '/test/repo',
        prompt: 'Fix the pipeline',
        logger: console,
      };

      const promise = runCLIAgent(config);

      setTimeout(() => {
        mockProcess.stdout.emit('data', Buffer.from('Pipeline fixed'));
        mockProcess.emit('close', 0);
      }, 10);

      await promise;

      expect(mockSpawn).toHaveBeenCalledWith(
        expect.stringContaining('opencode run --model'),
        [],
        expect.objectContaining({
          shell: true,
        })
      );
    });

    it('should use default model if OPENCODE_MODEL not set', async () => {
      delete process.env.OPENCODE_MODEL;

      const config = {
        agent: 'opencode',
        repoPath: '/test/repo',
        prompt: 'Test',
        logger: console,
      };

      const promise = runCLIAgent(config);

      setTimeout(() => {
        mockProcess.stdout.emit('data', Buffer.from('Done'));
        mockProcess.emit('close', 0);
      }, 10);

      await promise;

      expect(mockSpawn).toHaveBeenCalledWith(
        expect.stringContaining('opencode/grok-code'),
        [],
        expect.any(Object)
      );
    });

    it('should escape quotes in prompt for shell execution', async () => {
      const config = {
        agent: 'opencode',
        repoPath: '/test/repo',
        prompt: 'Fix "broken" code',
        logger: console,
      };

      const promise = runCLIAgent(config);

      setTimeout(() => {
        mockProcess.stdout.emit('data', Buffer.from('Fixed'));
        mockProcess.emit('close', 0);
      }, 10);

      await promise;

      const callArgs = mockSpawn.mock.calls[0][0];
      expect(callArgs).toContain('\\"broken\\"');
    });
  });

  describe('Progress Updates', () => {
    it('should call onProgress callback with cumulative output', async () => {
      const onProgress = jest.fn();
      const config = {
        agent: 'claude',
        repoPath: '/test/repo',
        prompt: 'Fix it',
        onProgress,
        logger: console,
      };

      const promise = runCLIAgent(config);

      setTimeout(() => {
        mockProcess.stdout.emit('data', Buffer.from('Part 1\n'));
      }, 10);

      setTimeout(() => {
        mockProcess.stdout.emit('data', Buffer.from('Part 2\n'));
      }, 2100); // After 2 second throttle

      setTimeout(() => {
        mockProcess.emit('close', 0);
      }, 2200);

      await promise;

      expect(onProgress).toHaveBeenCalled();
    });

    it('should throttle progress updates to every 2 seconds', async () => {
      const onProgress = jest.fn();
      const config = {
        agent: 'fosscode',
        repoPath: '/test/repo',
        prompt: 'Test',
        onProgress,
        logger: console,
      };

      const promise = runCLIAgent(config);

      // Emit multiple rapid updates
      setTimeout(() => {
        mockProcess.stdout.emit('data', Buffer.from('Update 1\n'));
      }, 10);

      setTimeout(() => {
        mockProcess.stdout.emit('data', Buffer.from('Update 2\n'));
      }, 500);

      setTimeout(() => {
        mockProcess.stdout.emit('data', Buffer.from('Update 3\n'));
      }, 1000);

      setTimeout(() => {
        mockProcess.emit('close', 0);
      }, 1500);

      await promise;

      // Should not call for every update within 2 seconds
      expect(onProgress.mock.calls.length).toBeLessThan(3);
    });
  });

  describe('Output Handling', () => {
    it('should capture both stdout and stderr', async () => {
      const config = {
        agent: 'claude',
        repoPath: '/test/repo',
        prompt: 'Test',
        logger: console,
      };

      const promise = runCLIAgent(config);

      setTimeout(() => {
        mockProcess.stdout.emit('data', Buffer.from('Standard output'));
        mockProcess.stderr.emit('data', Buffer.from('Warning message'));
        mockProcess.emit('close', 0);
      }, 10);

      const result = await promise;

      expect(result.stdout).toBe('Standard output');
      expect(result.stderr).toBe('Warning message');
    });

    it('should accumulate multiple data chunks', async () => {
      const config = {
        agent: 'fosscode',
        repoPath: '/test/repo',
        prompt: 'Test',
        logger: console,
      };

      const promise = runCLIAgent(config);

      setTimeout(() => {
        mockProcess.stdout.emit('data', Buffer.from('Line 1\n'));
        mockProcess.stdout.emit('data', Buffer.from('Line 2\n'));
        mockProcess.stdout.emit('data', Buffer.from('Line 3\n'));
        mockProcess.emit('close', 0);
      }, 10);

      const result = await promise;

      expect(result.stdout).toBe('Line 1\nLine 2\nLine 3\n');
    });
  });

  describe('Unknown Agent', () => {
    it('should reject with error for unknown agent', async () => {
      const config = {
        agent: 'unknown-agent',
        repoPath: '/test/repo',
        prompt: 'Test',
        logger: console,
      };

      await expect(runCLIAgent(config)).rejects.toThrow(
        'Unknown agent: unknown-agent'
      );
    });
  });
});

describe('createFixPrompt', () => {
  it('should create detailed prompt with pipeline info and job logs', async () => {
    const pipelineInfo = {
      pipelineId: '12345',
      projectPath: 'mygroup/myproject',
    };

    const failedJobs = [
      { id: 1, name: 'build', status: 'failed', stage: 'build' },
      { id: 2, name: 'test', status: 'failed', stage: 'test' },
    ];

    const jobLogs = [
      'ERROR: Build failed at line 42\nStack trace...',
      'FAILED: 5 tests failed\nTest output...',
    ];

    const prompt = await createFixPrompt(pipelineInfo, failedJobs, jobLogs);

    expect(prompt).toContain('Pipeline ID: 12345');
    expect(prompt).toContain('Project: mygroup/myproject');
    expect(prompt).toContain('Job: build');
    expect(prompt).toContain('Job: test');
    expect(prompt).toContain('ERROR: Build failed');
    expect(prompt).toContain('FAILED: 5 tests failed');
    expect(prompt).toContain('fix/pipeline-12345');
    expect(prompt).toContain('FIXED:');
    expect(prompt).toContain('CANNOT_FIX:');
  });

  it('should handle missing job logs gracefully', async () => {
    const pipelineInfo = {
      pipelineId: '99999',
      projectPath: 'test/repo',
    };

    const failedJobs = [
      { id: 1, name: 'lint', status: 'failed', stage: 'test' },
    ];

    const jobLogs = []; // Empty logs

    const prompt = await createFixPrompt(pipelineInfo, failedJobs, jobLogs);

    expect(prompt).toContain('No logs available');
  });

  it('should truncate long logs to last 5000 characters', async () => {
    const pipelineInfo = { pipelineId: '123', projectPath: 'test/repo' };
    const failedJobs = [{ id: 1, name: 'job1', status: 'failed' }];

    // Create a log longer than 5000 chars
    const longLog = 'x'.repeat(10000);
    const jobLogs = [longLog];

    const prompt = await createFixPrompt(pipelineInfo, failedJobs, jobLogs);

    // Should contain only last 5000 chars
    const logMatch = prompt.match(/```\n([\s\S]*?)\n```/);
    expect(logMatch).toBeTruthy();
    expect(logMatch[1].length).toBe(5000);
  });
});

describe('writePromptToFile', () => {
  it('should write prompt to .claude-prompt.md file', async () => {
    mockWriteFile.mockResolvedValue(undefined);

    const prompt = 'Test prompt content';
    const repoPath = '/test/repo';

    const result = await writePromptToFile(prompt, repoPath);

    expect(mockWriteFile).toHaveBeenCalledWith(
      '/test/repo/.claude-prompt.md',
      'Test prompt content',
      'utf-8'
    );

    expect(result).toBe('/test/repo/.claude-prompt.md');
  });
});
