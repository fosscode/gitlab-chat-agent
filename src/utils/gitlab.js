import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

// Set GITLAB_TOKEN and GITLAB_HOST env vars for glab authentication
const glabEnv = {
  ...process.env,
  GITLAB_TOKEN: process.env.GITLAB_TOKEN || '',
  GITLAB_HOST: process.env.GITLAB_HOST || 'https://gitlab.com',
};

// Parse project aliases from environment
let projectAliases = {};
try {
  projectAliases = JSON.parse(process.env.GITLAB_PROJECT_ALIASES || '{}');
} catch (error) {
  console.warn('Failed to parse GITLAB_PROJECT_ALIASES:', error.message);
}

/**
 * Resolves project path from alias or returns the path as-is
 */
export function resolveProjectPath(projectPath) {
  if (!projectPath) {
    return process.env.GITLAB_DEFAULT_PROJECT || '';
  }

  // Check if it's an alias
  const resolved = projectAliases[projectPath.toLowerCase()];
  if (resolved) {
    console.log(`Resolved project alias "${projectPath}" -> "${resolved}"`);
    return resolved;
  }

  // Return as-is if not an alias
  return projectPath;
}

/**
 * Helper to run glab commands with authentication and retry logic
 */
async function runGlabCommand(command, retries = 3) {
  let lastError;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      console.log(`Running glab command (attempt ${attempt}/${retries}): ${command}`);
      return await execAsync(command, { env: glabEnv });
    } catch (error) {
      lastError = error;
      console.warn(`Glab command failed (attempt ${attempt}/${retries}):`, error.message);

      if (attempt < retries) {
        // Wait before retrying (exponential backoff)
        const waitTime = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
        console.log(`Waiting ${waitTime}ms before retry...`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
      }
    }
  }

  throw lastError;
}

/**
 * Fetches pipeline information using glab CLI
 */
export async function getPipelineInfo(projectPath, pipelineId) {
  try {
    const resolvedPath = resolveProjectPath(projectPath);
    const { stdout } = await runGlabCommand(
      `glab ci view ${pipelineId} --repo ${resolvedPath} -o json`
    );
    return JSON.parse(stdout);
  } catch (error) {
    console.error('Error fetching pipeline info:', error);
    throw new Error(`Failed to fetch pipeline ${pipelineId}: ${error.message}`);
  }
}

/**
 * Fetches job logs for a specific job
 */
export async function getJobLogs(projectPath, jobId) {
  try {
    const resolvedPath = resolveProjectPath(projectPath);
    const { stdout } = await runGlabCommand(
      `glab ci trace ${jobId} --repo ${resolvedPath}`
    );
    return stdout;
  } catch (error) {
    console.error('Error fetching job logs:', error);
    throw new Error(`Failed to fetch job logs for ${jobId}: ${error.message}`);
  }
}

/**
 * Lists all failed jobs in a pipeline
 */
export async function getFailedJobs(projectPath, pipelineId) {
  try {
    const resolvedPath = resolveProjectPath(projectPath);
    // Get pipeline status
    const { stdout } = await runGlabCommand(
      `glab ci status --repo ${resolvedPath} --pipeline-id ${pipelineId} -o json`
    );

    const jobs = JSON.parse(stdout);
    return jobs.filter(job => job.status === 'failed');
  } catch (error) {
    // If the structured command fails, try getting pipeline info
    try {
      const pipelineInfo = await getPipelineInfo(projectPath, pipelineId);
      // Extract failed jobs from pipeline info
      return (pipelineInfo.jobs || []).filter(job => job.status === 'failed');
    } catch (fallbackError) {
      console.error('Error fetching failed jobs:', error);
      throw new Error(`Failed to fetch failed jobs: ${error.message}`);
    }
  }
}

/**
 * Clones or updates a GitLab repository
 */
export async function cloneOrUpdateRepo(projectPath, basePath) {
  const resolvedPath = resolveProjectPath(projectPath);
  const repoPath = `${basePath}/${resolvedPath}`;

  try {
    // Check if repo already exists
    await execAsync(`test -d ${repoPath}/.git`);

    // Repo exists, update it
    console.log(`Updating existing repo at ${repoPath}`);
    await execAsync(`cd ${repoPath} && git fetch --all && git pull`);

    return repoPath;
  } catch {
    // Repo doesn't exist, clone it
    console.log(`Cloning repo ${resolvedPath} to ${repoPath}`);
    const projectDir = repoPath.substring(0, repoPath.lastIndexOf('/'));
    await execAsync(`mkdir -p ${projectDir}`);
    await runGlabCommand(`glab repo clone ${resolvedPath} ${repoPath}`);

    return repoPath;
  }
}

/**
 * Gets the commit SHA for a pipeline
 */
export async function getPipelineCommit(projectPath, pipelineId) {
  try {
    const pipelineInfo = await getPipelineInfo(projectPath, pipelineId);
    return pipelineInfo.sha || pipelineInfo.commit?.id;
  } catch (error) {
    console.error('Error fetching pipeline commit:', error);
    return null;
  }
}

/**
 * Creates a new GitLab issue
 */
export async function createIssue(projectPath, title, description = '') {
  try {
    const resolvedPath = resolveProjectPath(projectPath);
    const { stdout } = await runGlabCommand(
      `glab issue create --repo ${resolvedPath} --title "${title}" --description "${description}"`
    );

    // Extract issue number from output (e.g., "Created issue #123")
    const match = stdout.match(/#(\d+)/);
    return {
      success: true,
      issueNumber: match ? match[1] : null,
      output: stdout.trim(),
    };
  } catch (error) {
    console.error('Error creating issue:', error);
    throw new Error(`Failed to create issue: ${error.message}`);
  }
}

/**
 * Closes a GitLab issue
 */
export async function closeIssue(projectPath, issueNumber, comment = '') {
  try {
    const resolvedPath = resolveProjectPath(projectPath);
    // Add a comment if provided
    if (comment) {
      await runGlabCommand(
        `glab issue note ${issueNumber} --repo ${resolvedPath} --message "${comment}"`
      );
    }

    // Close the issue
    const { stdout } = await runGlabCommand(
      `glab issue close ${issueNumber} --repo ${resolvedPath}`
    );

    return {
      success: true,
      output: stdout.trim(),
    };
  } catch (error) {
    console.error('Error closing issue:', error);
    throw new Error(`Failed to close issue #${issueNumber}: ${error.message}`);
  }
}

/**
 * Gets issue details using GitLab API
 */
export async function getIssue(projectPath, issueNumber) {
  try {
    const resolvedPath = resolveProjectPath(projectPath);
    const gitlabHost = process.env.GITLAB_HOST || 'https://gitlab.com';
    const token = process.env.GITLAB_TOKEN;

    // Encode project path for URL
    const encodedPath = encodeURIComponent(resolvedPath);
    const apiUrl = `${gitlabHost}/api/v4/projects/${encodedPath}/issues/${issueNumber}`;

    const response = await fetch(apiUrl, {
      headers: {
        'PRIVATE-TOKEN': token,
      },
    });

    if (!response.ok) {
      throw new Error(`GitLab API returned ${response.status}: ${await response.text()}`);
    }

    return await response.json();
  } catch (error) {
    console.error('Error fetching issue:', error);
    throw new Error(`Failed to fetch issue #${issueNumber}: ${error.message}`);
  }
}

/**
 * Lists issues in a project using GitLab API
 */
export async function listIssues(projectPath, state = 'opened') {
  try {
    // Resolve project alias
    const resolvedPath = resolveProjectPath(projectPath);

    const gitlabHost = process.env.GITLAB_HOST || 'https://gitlab.com';
    const token = process.env.GITLAB_TOKEN;

    // Encode project path for URL
    const encodedPath = encodeURIComponent(resolvedPath);

    // Map state to API parameter
    const stateParam = state === 'all' ? '' : `&state=${state}`;

    const apiUrl = `${gitlabHost}/api/v4/projects/${encodedPath}/issues?per_page=30${stateParam}`;

    const response = await fetch(apiUrl, {
      headers: {
        'PRIVATE-TOKEN': token,
      },
    });

    if (!response.ok) {
      throw new Error(`GitLab API returned ${response.status}: ${await response.text()}`);
    }

    return await response.json();
  } catch (error) {
    console.error('Error listing issues:', error);
    throw new Error(`Failed to list issues: ${error.message}`);
  }
}

/**
 * Gets the repository path based on project path
 */
export function getRepoPath(projectPath) {
  // Use environment variable for custom repo path, or default to standard location
  const customRepoPath = process.env.CUSTOM_REPO_PATH;
  if (customRepoPath) {
    return customRepoPath.replace(/^~/, process.env.HOME);
  }

  const basePath = process.env.REPO_BASE_PATH || '/tmp/gitlab-repos';
  const resolvedPath = resolveProjectPath(projectPath);
  return `${basePath}/${resolvedPath}`;
}

/**
 * Adds a comment to a GitLab merge request
 */
export async function commentOnMR(projectPath, mrNumber, comment) {
  try {
    const resolvedPath = resolveProjectPath(projectPath);
    const { stdout } = await runGlabCommand(
      `glab mr note ${mrNumber} --repo ${resolvedPath} --message "${comment}"`
    );
    return {
      success: true,
      output: stdout.trim(),
    };
  } catch (error) {
    console.error('Error commenting on MR:', error);
    throw new Error(`Failed to comment on MR !${mrNumber}: ${error.message}`);
  }
}

/**
 * Adds a comment to a GitLab issue
 */
export async function commentOnIssue(projectPath, issueNumber, comment) {
  try {
    const resolvedPath = resolveProjectPath(projectPath);
    const { stdout } = await runGlabCommand(
      `glab issue note ${issueNumber} --repo ${resolvedPath} --message "${comment}"`
    );
    return {
      success: true,
      output: stdout.trim(),
    };
  } catch (error) {
    console.error('Error commenting on issue:', error);
    throw new Error(`Failed to comment on issue #${issueNumber}: ${error.message}`);
  }
}

/**
 * Ensures a repository is cloned and up to date
 */
export async function ensureRepoCloned(projectPath, logger) {
  const basePath = process.env.REPO_BASE_PATH || '/tmp/gitlab-repos';
  const repoPath = await cloneOrUpdateRepo(projectPath, basePath);
  logger?.info(`Repository ready at: ${repoPath}`);
  return repoPath;
}
