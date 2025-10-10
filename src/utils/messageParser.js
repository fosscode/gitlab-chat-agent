/**
 * Parses Slack messages to detect GitLab pipeline failures
 * Supports various GitLab notification formats
 */
export function parseGitLabMessage(text) {
  if (!text) return null;

  // Pattern 1: GitLab Slack integration format
  // Example: "Pipeline #12345 failed in project-name/repo-name"
  const pattern1 = /[Pp]ipeline\s+#?(\d+)\s+failed.*?(?:in|for|on)\s+([^\s]+)/;
  const match1 = text.match(pattern1);

  if (match1) {
    return {
      pipelineId: match1[1],
      projectPath: match1[2],
      rawMessage: text,
    };
  }

  // Pattern 2: Direct pipeline URL
  // Example: "Failed: https://gitlab.com/group/project/-/pipelines/12345"
  const pattern2 = /(?:failed|failure).*?https?:\/\/([^\/]+)\/([\w\-\.\/]+)\/-\/pipelines\/(\d+)/i;
  const match2 = text.match(pattern2);

  if (match2) {
    return {
      gitlabHost: match2[1],
      projectPath: match2[2],
      pipelineId: match2[3],
      rawMessage: text,
    };
  }

  // Pattern 3: Job failure
  // Example: "Job build failed in pipeline #12345 for project/repo"
  const pattern3 = /[Jj]ob\s+(\w+)\s+failed.*?pipeline\s+#?(\d+).*?(?:in|for)\s+([^\s]+)/;
  const match3 = text.match(pattern3);

  if (match3) {
    return {
      jobName: match3[1],
      pipelineId: match3[2],
      projectPath: match3[3],
      rawMessage: text,
    };
  }

  // Check for common failure keywords
  const hasFailureKeyword = /\b(failed|failure|error|broken)\b/i.test(text);
  const hasPipelineKeyword = /\b(pipeline|ci\/cd|job|build)\b/i.test(text);

  // If message contains both failure and pipeline keywords, try to extract any numbers as pipeline ID
  if (hasFailureKeyword && hasPipelineKeyword) {
    const numbers = text.match(/\b\d{4,}\b/); // Look for 4+ digit numbers (likely pipeline IDs)
    if (numbers) {
      return {
        pipelineId: numbers[0],
        rawMessage: text,
        uncertain: true, // Flag that we're not 100% certain about the format
      };
    }
  }

  return null;
}

/**
 * Extracts GitLab project path from various URL formats
 */
export function extractProjectPath(url) {
  const match = url.match(/https?:\/\/[^\/]+\/([^\/]+\/[^\/]+)/);
  return match ? match[1] : null;
}

/**
 * Parses issue-related commands from Slack messages
 * Supports: create, close, list, show/view
 */
export function parseIssueCommand(text) {
  if (!text) return null;

  // Command 1: Create issue
  // Example: "create issue in group/project: Fix the pipeline"
  // Example: "open issue in group/project: Fix the pipeline | This is the description"
  const createPattern = /(?:create|open)\s+issue\s+(?:in|for)\s+([^\s:]+):\s*([^|]+)(?:\|\s*(.+))?/i;
  const createMatch = text.match(createPattern);

  if (createMatch) {
    return {
      action: 'create',
      projectPath: createMatch[1],
      title: createMatch[2].trim(),
      description: createMatch[3] ? createMatch[3].trim() : '',
      rawMessage: text,
    };
  }

  // Command 2: Close issue
  // Example: "close issue #123 in group/project"
  // Example: "close issue #123 in group/project: Fixed this"
  const closePattern = /close\s+issue\s+#?(\d+)\s+(?:in|for)\s+([^\s:]+)(?::\s*(.+))?/i;
  const closeMatch = text.match(closePattern);

  if (closeMatch) {
    return {
      action: 'close',
      issueNumber: closeMatch[1],
      projectPath: closeMatch[2],
      comment: closeMatch[3] ? closeMatch[3].trim() : '',
      rawMessage: text,
    };
  }

  // Command 3: List issues
  // Example: "list issues in group/project"
  // Example: "list opened issues in group/project"
  // Example: "list closed issues in group/project"
  const listPattern = /list\s+(?:(opened|closed|all)\s+)?issues\s+(?:in|for)\s+([^\s]+)/i;
  const listMatch = text.match(listPattern);

  if (listMatch) {
    return {
      action: 'list',
      state: listMatch[1] || 'opened',
      projectPath: listMatch[2],
      rawMessage: text,
    };
  }

  // Command 4: Show/view issue details
  // Example: "show issue #123 in group/project"
  // Example: "view issue #123 in group/project"
  const viewPattern = /(?:show|view|get)\s+issue\s+#?(\d+)\s+(?:in|for)\s+([^\s]+)/i;
  const viewMatch = text.match(viewPattern);

  if (viewMatch) {
    return {
      action: 'view',
      issueNumber: viewMatch[1],
      projectPath: viewMatch[2],
      rawMessage: text,
    };
  }

  return null;
}

/**
 * Extracts project path from prompt if present
 * @param {string} prompt - The prompt text
 * @returns {object} { projectPath, cleanPrompt }
 */
function extractProjectFromPrompt(prompt) {
  const projectPattern = /^in\s+([^\s:]+):\s*(.+)$/i;
  const match = prompt.match(projectPattern);
  if (match) {
    return {
      projectPath: match[1],
      cleanPrompt: match[2].trim()
    };
  }
  return {
    projectPath: 'myorg/myproject', // default
    cleanPrompt: prompt
  };
}

/**
 * Parses CLI agent run commands from Slack messages
 * Supports: run opencode/fosscode/claude/cursor-agent with <prompt>
 */
export function parseOpenCodeCommand(text) {
  if (!text) return null;

  // Command: Run CLI Agent (opencode, fosscode, claude, cursor-agent, etc.)
  // Examples:
  //   "run fosscode: what is the date"
  //   "run fosscode and ask for the date"
  //   "use fosscode to list all files"
  //   "fosscode: show me the package.json"
  //   "ask fosscode what is the weather"
  //   "run claude whats todays date"

  // Agent names to match
  const agents = 'opencode|fosscode|claude|cursor-agent|ai';

  // Pattern 1: "run <agent>: <prompt>"
  const pattern1 = new RegExp(`(?:run|use|ask)\\s+(${agents})\\s*:\\s*(.+)`, 'i');
  const match1 = text.match(pattern1);

  if (match1) {
    const { projectPath, cleanPrompt } = extractProjectFromPrompt(match1[2].trim());
    return {
      action: 'run_opencode',
      agent: match1[1].toLowerCase(),
      prompt: cleanPrompt,
      projectPath,
      rawMessage: text,
    };
  }

  // Pattern 2: "run <agent> and <prompt>" or "run <agent> to <prompt>"
  const pattern2 = new RegExp(`(?:run|use|ask)\\s+(${agents})\\s+(?:and|to)\\s+(.+)`, 'i');
  const match2 = text.match(pattern2);

  if (match2) {
    const { projectPath, cleanPrompt } = extractProjectFromPrompt(match2[2].trim());
    return {
      action: 'run_opencode',
      agent: match2[1].toLowerCase(),
      prompt: cleanPrompt,
      projectPath,
      rawMessage: text,
    };
  }

  // Pattern 2.5: "run <agent> <prompt>" (direct prompt without and/to)
  const pattern25 = new RegExp(`(?:run|use|ask)\\s+(${agents})\\s+(.+)`, 'i');
  const match25 = text.match(pattern25);

  if (match25 && !match2 && !match1) { // Only if not matched by previous patterns
    const { projectPath, cleanPrompt } = extractProjectFromPrompt(match25[2].trim());
    return {
      action: 'run_opencode',
      agent: match25[1].toLowerCase(),
      prompt: cleanPrompt,
      projectPath,
      rawMessage: text,
    };
  }

  // Pattern 3: "<agent> <prompt>" (simplified - agent name at start)
  const pattern3 = new RegExp(`^(${agents})\\s+(.+)`, 'i');
  const match3 = text.match(pattern3);

  if (match3) {
    const { projectPath, cleanPrompt } = extractProjectFromPrompt(match3[2].trim());
    return {
      action: 'run_opencode',
      agent: match3[1].toLowerCase(),
      prompt: cleanPrompt,
      projectPath,
      rawMessage: text,
    };
  }

  // Pattern 4: "run <agent> in <project>: <prompt>" or "run <agent> in <project> and <prompt>"
  const pattern4 = new RegExp(`(?:run|use|ask)\\s+(${agents})\\s+(?:in|for)\\s+([^\\s:]+)\\s*(?::|and|to)\\s*(.+)`, 'i');
  const match4 = text.match(pattern4);

  if (match4) {
    return {
      action: 'run_opencode',
      agent: match4[1].toLowerCase(),
      projectPath: match4[2],
      prompt: match4[3].trim(),
      rawMessage: text,
    };
  }

  return null;
}
