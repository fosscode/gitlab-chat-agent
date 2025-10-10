import { describe, it, expect } from '@jest/globals';
import {
  parseGitLabMessage,
  parseIssueCommand,
  parseOpenCodeCommand,
  extractProjectPath,
} from '../src/utils/messageParser.js';

describe('parseGitLabMessage', () => {
  it('should parse pipeline failure format 1', () => {
    const result = parseGitLabMessage('Pipeline #12345 failed in mygroup/myproject');
    expect(result).toEqual({
      pipelineId: '12345',
      projectPath: 'mygroup/myproject',
      rawMessage: 'Pipeline #12345 failed in mygroup/myproject',
    });
  });

  it('should parse pipeline failure with "for"', () => {
    const result = parseGitLabMessage('Pipeline 67890 failed for owner/repo');
    expect(result).toEqual({
      pipelineId: '67890',
      projectPath: 'owner/repo',
      rawMessage: 'Pipeline 67890 failed for owner/repo',
    });
  });

  it('should parse direct pipeline URL', () => {
    const result = parseGitLabMessage(
      'Failed: https://gitlab.com/group/project/-/pipelines/99999'
    );
    expect(result).toEqual({
      gitlabHost: 'gitlab.com',
      projectPath: 'group/project',
      pipelineId: '99999',
      rawMessage: 'Failed: https://gitlab.com/group/project/-/pipelines/99999',
    });
  });

  it('should parse job failure', () => {
    const result = parseGitLabMessage(
      'Job build failed in pipeline #54321 for test/repo'
    );
    expect(result).toEqual({
      jobName: 'build',
      pipelineId: '54321',
      projectPath: 'test/repo',
      rawMessage: 'Job build failed in pipeline #54321 for test/repo',
    });
  });

  it('should return null for non-matching messages', () => {
    const result = parseGitLabMessage('This is just a regular message');
    expect(result).toBeNull();
  });

  it('should handle uncertain matches with keywords', () => {
    const result = parseGitLabMessage('Pipeline build is broken 12345');
    expect(result).toEqual({
      pipelineId: '12345',
      rawMessage: 'Pipeline build is broken 12345',
      uncertain: true,
    });
  });
});

describe('parseIssueCommand', () => {
  it('should parse create issue command', () => {
    const result = parseIssueCommand('create issue in owner/repo: Fix the bug');
    expect(result).toEqual({
      action: 'create',
      projectPath: 'owner/repo',
      title: 'Fix the bug',
      description: '',
      rawMessage: 'create issue in owner/repo: Fix the bug',
    });
  });

  it('should parse create issue with description', () => {
    const result = parseIssueCommand(
      'open issue in group/project: Add feature | This is a long description'
    );
    expect(result).toEqual({
      action: 'create',
      projectPath: 'group/project',
      title: 'Add feature',
      description: 'This is a long description',
      rawMessage:
        'open issue in group/project: Add feature | This is a long description',
    });
  });

  it('should parse close issue command', () => {
    const result = parseIssueCommand('close issue #123 in owner/repo');
    expect(result).toEqual({
      action: 'close',
      issueNumber: '123',
      projectPath: 'owner/repo',
      comment: '',
      rawMessage: 'close issue #123 in owner/repo',
    });
  });

  it('should parse close issue with comment', () => {
    const result = parseIssueCommand(
      'close issue #456 in test/repo: Fixed by MR !789'
    );
    expect(result).toEqual({
      action: 'close',
      issueNumber: '456',
      projectPath: 'test/repo',
      comment: 'Fixed by MR !789',
      rawMessage: 'close issue #456 in test/repo: Fixed by MR !789',
    });
  });

  it('should parse list issues command', () => {
    const result = parseIssueCommand('list issues in group/project');
    expect(result).toEqual({
      action: 'list',
      state: 'opened',
      projectPath: 'group/project',
      rawMessage: 'list issues in group/project',
    });
  });

  it('should parse list closed issues', () => {
    const result = parseIssueCommand('list closed issues in owner/repo');
    expect(result).toEqual({
      action: 'list',
      state: 'closed',
      projectPath: 'owner/repo',
      rawMessage: 'list closed issues in owner/repo',
    });
  });

  it('should parse view issue command', () => {
    const result = parseIssueCommand('show issue #789 in test/project');
    expect(result).toEqual({
      action: 'view',
      issueNumber: '789',
      projectPath: 'test/project',
      rawMessage: 'show issue #789 in test/project',
    });
  });

  it('should return null for non-issue commands', () => {
    const result = parseIssueCommand('this is not a command');
    expect(result).toBeNull();
  });
});

describe('parseOpenCodeCommand', () => {
  it('should parse "run opencode:" format', () => {
    const result = parseOpenCodeCommand('run opencode: list all files');
    expect(result).toEqual({
      action: 'run_opencode',
      agent: 'opencode',
      prompt: 'list all files',
      projectPath: 'myorg/myproject',
      rawMessage: 'run opencode: list all files',
    });
  });

  it('should parse "run opencode and" format', () => {
    const result = parseOpenCodeCommand('run opencode and check the tests');
    expect(result).toEqual({
      action: 'run_opencode',
      agent: 'opencode',
      prompt: 'check the tests',
      projectPath: 'myorg/myproject',
      rawMessage: 'run opencode and check the tests',
    });
  });

  it('should parse "run opencode to" format', () => {
    const result = parseOpenCodeCommand('run opencode to fix the bug');
    expect(result).toEqual({
      action: 'run_opencode',
      agent: 'opencode',
      prompt: 'fix the bug',
      projectPath: 'myorg/myproject',
      rawMessage: 'run opencode to fix the bug',
    });
  });

  it('should parse direct "opencode" format', () => {
    const result = parseOpenCodeCommand('opencode show me the README');
    expect(result).toEqual({
      action: 'run_opencode',
      agent: 'opencode',
      prompt: 'show me the README',
      projectPath: 'myorg/myproject',
      rawMessage: 'opencode show me the README',
    });
  });

  it('should parse with project path', () => {
    const result = parseOpenCodeCommand(
      'run opencode in mygroup/myproject: analyze the code'
    );
    expect(result).toEqual({
      action: 'run_opencode',
      agent: 'opencode',
      projectPath: 'mygroup/myproject',
      prompt: 'analyze the code',
      rawMessage: 'run opencode in mygroup/myproject: analyze the code',
    });
  });

  it('should return null for non-opencode commands', () => {
    const result = parseOpenCodeCommand('this is not a command');
    expect(result).toBeNull();
  });

  // Test all supported agents
  it('should parse "run fosscode:" format', () => {
    const result = parseOpenCodeCommand('run fosscode: check the code');
    expect(result).toEqual({
      action: 'run_opencode',
      agent: 'fosscode',
      prompt: 'check the code',
      projectPath: 'myorg/myproject',
      rawMessage: 'run fosscode: check the code',
    });
  });

  it('should parse "run claude:" format', () => {
    const result = parseOpenCodeCommand('run claude: fix the bug');
    expect(result).toEqual({
      action: 'run_opencode',
      agent: 'claude',
      prompt: 'fix the bug',
      projectPath: 'myorg/myproject',
      rawMessage: 'run claude: fix the bug',
    });
  });

  it('should parse "run cursor-agent:" format', () => {
    const result = parseOpenCodeCommand('run cursor-agent: analyze files');
    expect(result).toEqual({
      action: 'run_opencode',
      agent: 'cursor-agent',
      prompt: 'analyze files',
      projectPath: 'myorg/myproject',
      rawMessage: 'run cursor-agent: analyze files',
    });
  });

  it('should parse direct "fosscode" command', () => {
    const result = parseOpenCodeCommand('fosscode list all files');
    expect(result).toEqual({
      action: 'run_opencode',
      agent: 'fosscode',
      prompt: 'list all files',
      projectPath: 'myorg/myproject',
      rawMessage: 'fosscode list all files',
    });
  });

  it('should parse direct "claude" command', () => {
    const result = parseOpenCodeCommand('claude review the code');
    expect(result).toEqual({
      action: 'run_opencode',
      agent: 'claude',
      prompt: 'review the code',
      projectPath: 'myorg/myproject',
      rawMessage: 'claude review the code',
    });
  });

  it('should parse "run ai:" using default agent', () => {
    const result = parseOpenCodeCommand('run ai: run tests');
    expect(result).toEqual({
      action: 'run_opencode',
      agent: 'ai',
      prompt: 'run tests',
      projectPath: 'myorg/myproject',
      rawMessage: 'run ai: run tests',
    });
  });

  it('should be case insensitive for agent names', () => {
    const result = parseOpenCodeCommand('run CLAUDE: test');
    expect(result).toEqual({
      action: 'run_opencode',
      agent: 'claude',
      prompt: 'test',
      projectPath: 'myorg/myproject',
      rawMessage: 'run CLAUDE: test',
    });
  });

  it('should parse agent with "and" format', () => {
    const result = parseOpenCodeCommand('run fosscode and check logs');
    expect(result).toEqual({
      action: 'run_opencode',
      agent: 'fosscode',
      prompt: 'check logs',
      projectPath: 'myorg/myproject',
      rawMessage: 'run fosscode and check logs',
    });
  });

  it('should parse agent with "to" format', () => {
    const result = parseOpenCodeCommand('run claude to fix tests');
    expect(result).toEqual({
      action: 'run_opencode',
      agent: 'claude',
      prompt: 'fix tests',
      projectPath: 'myorg/myproject',
      rawMessage: 'run claude to fix tests',
    });
  });

  it('should parse agent with project path', () => {
    const result = parseOpenCodeCommand(
      'run fosscode in group/repo: analyze'
    );
    expect(result).toEqual({
      action: 'run_opencode',
      agent: 'fosscode',
      projectPath: 'group/repo',
      prompt: 'analyze',
      rawMessage: 'run fosscode in group/repo: analyze',
    });
  });
});

describe('extractProjectPath', () => {
  it('should extract project path from URL', () => {
    const result = extractProjectPath('https://gitlab.com/group/project/-/pipelines/123');
    expect(result).toBe('group/project');
  });

  it('should handle URL without trailing path', () => {
    const result = extractProjectPath('https://gitlab.com/owner/repo/');
    expect(result).toBe('owner/repo');
  });

  it('should return null for invalid URL', () => {
    const result = extractProjectPath('not a url');
    expect(result).toBeNull();
  });
});
