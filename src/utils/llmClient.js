/**
 * LLM Client for natural language processing
 * Uses LM Studio (OpenAI-compatible API) running locally
 */

/**
 * Calls local LLM to parse natural language into structured commands
 */
export async function parseNaturalLanguage(userMessage, conversationContext = null) {
  const LLM_ENDPOINT = process.env.LLM_ENDPOINT || 'http://host.docker.internal:1234/v1/chat/completions';
  const LLM_MODEL = process.env.LLM_MODEL || 'local-model';
  const LLM_ENABLED = process.env.LLM_ENABLED !== 'false'; // Enabled by default

  if (!LLM_ENABLED) {
    return null;
  }

  const systemPrompt = `You are a GitLab assistant that parses user requests into structured commands.

Available commands:
1. List issues: { "action": "list", "projectPath": "group/project", "state": "opened|closed|all" }
2. Create issue: { "action": "create", "projectPath": "group/project", "title": "title", "description": "desc" }
3. Close issue: { "action": "close", "projectPath": "group/project", "issueNumber": "123", "comment": "optional" }
4. View issue: { "action": "view", "projectPath": "group/project", "issueNumber": "123" }
5. Pipeline failure: { "action": "pipeline", "projectPath": "group/project", "pipelineId": "12345" }
6. Run OpenCode: { "action": "run_opencode", "projectPath": "group/project", "prompt": "user's request" }

Rules:
- If user doesn't specify a project, use "myorg/myproject" as the default project
- For "list issues", default state is "opened" unless specified
- Extract project paths from URLs if provided
- Return ONLY valid JSON, no explanation
- If request is unclear or missing important info (like issue title), return: { "action": "clarify", "missing": "description of what's missing" }
- If user asks to "run opencode", "use opencode", "ask opencode", or similar, use the "run_opencode" action
- If request is not related to GitLab or OpenCode, return: { "action": "unknown" }

Examples:
User: "list issues in gitlab-org/gitlab"
Response: { "action": "list", "projectPath": "gitlab-org/gitlab", "state": "opened" }

User: "create an issue in myproject/repo called 'Fix bug' with description 'The login is broken'"
Response: { "action": "create", "projectPath": "myproject/repo", "title": "Fix bug", "description": "The login is broken" }

User: "close issue 123 in myproject/repo"
Response: { "action": "close", "projectPath": "myproject/repo", "issueNumber": "123", "comment": "" }

User: "show me pipeline 456 for myproject/repo"
Response: { "action": "pipeline", "projectPath": "myproject/repo", "pipelineId": "456" }

User: "run opencode and ask for the date"
Response: { "action": "run_opencode", "projectPath": "myorg/myproject", "prompt": "what is today's date?" }

User: "use opencode to fix the login bug in myapp/backend"
Response: { "action": "run_opencode", "projectPath": "myapp/backend", "prompt": "fix the login bug" }`;

  try {
    const response = await fetch(LLM_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: LLM_MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          ...(conversationContext || []),
          { role: 'user', content: userMessage },
        ],
        temperature: 0.1, // Low temperature for consistent parsing
        max_tokens: 500,
      }),
      signal: AbortSignal.timeout(5000), // 5 second timeout
    });

    if (!response.ok) {
      console.warn(`LLM API returned ${response.status}, falling back to regex`);
      return null;
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;

    if (!content) {
      console.warn('LLM returned empty response');
      return null;
    }

    // Parse JSON response
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.warn('LLM response is not valid JSON:', content);
      return null;
    }

    const parsed = JSON.parse(jsonMatch[0]);
    console.log('🤖 LLM parsed command:', JSON.stringify(parsed));

    return parsed;
  } catch (error) {
    if (error.name === 'AbortError') {
      console.warn('LLM request timed out, falling back to regex');
    } else {
      console.warn('LLM parsing error:', error.message);
    }
    return null;
  }
}

/**
 * Converts LLM parsed command to the format expected by handlers
 */
export function convertLLMToCommand(llmParsed) {
  if (!llmParsed || llmParsed.action === 'unknown') {
    return null;
  }

  if (llmParsed.action === 'clarify') {
    return {
      type: 'clarify',
      message: `I need more information: ${llmParsed.missing || 'missing details'}`,
    };
  }

  // Map to issue command format
  if (['list', 'create', 'close', 'view'].includes(llmParsed.action)) {
    return {
      type: 'issue',
      command: llmParsed,
    };
  }

  // Map to pipeline format
  if (llmParsed.action === 'pipeline') {
    return {
      type: 'pipeline',
      command: {
        pipelineId: llmParsed.pipelineId,
        projectPath: llmParsed.projectPath,
      },
    };
  }

  // Map to run_opencode format
  if (llmParsed.action === 'run_opencode') {
    return {
      type: 'run_opencode',
      command: {
        projectPath: llmParsed.projectPath,
        prompt: llmParsed.prompt,
      },
    };
  }

  return null;
}

/**
 * Generates a natural language response using LLM
 */
export async function generateNaturalResponse(userMessage) {
  const LLM_ENDPOINT = process.env.LLM_ENDPOINT || 'http://host.docker.internal:1234/v1/chat/completions';
  const LLM_MODEL = process.env.LLM_MODEL || 'local-model';
  const LLM_ENABLED = process.env.LLM_ENABLED !== 'false';

  if (!LLM_ENABLED) {
    return null;
  }

  const systemPrompt = `You are a helpful GitLab assistant bot running in Slack. Your role is to:
- Help users manage GitLab issues and pipelines
- Run OpenCode AI agent to help with coding tasks
- Respond in a friendly, conversational manner
- Keep responses concise (2-3 sentences max)
- When users ask what you can do, explain your capabilities

Your capabilities:
- List, create, view, and close GitLab issues
- Run OpenCode with any prompt to help with coding, debugging, or general tasks
- Help with pipeline failures (automatically fix them!)
- Answer questions about GitLab workflows

Always be helpful and direct users to use specific commands when appropriate.`;

  try {
    const response = await fetch(LLM_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: LLM_MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessage },
        ],
        temperature: 0.7,
        max_tokens: 200,
      }),
      signal: AbortSignal.timeout(10000), // 10 second timeout
    });

    if (!response.ok) {
      console.warn(`LLM API returned ${response.status} for natural response`);
      return null;
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;

    if (!content) {
      console.warn('LLM returned empty response for natural language');
      return null;
    }

    console.log('🤖 LLM natural response:', content);
    return content;
  } catch (error) {
    if (error.name === 'AbortError') {
      console.warn('LLM natural response timed out');
    } else {
      console.warn('LLM natural response error:', error.message);
    }
    return null;
  }
}
