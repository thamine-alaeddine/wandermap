#!/usr/bin/env node
// PreToolUse hook (Bash) of the developer agent: work stays local until the
// story is done; scripts/finish-story.sh is the only way to push and open the PR.
// Exit code 2 = command blocked; the stderr message is sent back to the agent.

const PUBLISHING = /\bgit\s+push\b|\bgh\s+(pr\s+(create|merge|ready)|api)\b/;

let raw = '';
for await (const chunk of process.stdin) raw += chunk;

let command;
try {
  command = JSON.parse(raw)?.tool_input?.command ?? '';
} catch {
  console.error('Blocked: unreadable hook input, command refused as a precaution.');
  process.exit(2);
}

if (PUBLISHING.test(command)) {
  console.error(
    'Blocked: you work on the local repository only. When the story is done, ' +
      'run ./scripts/finish-story.sh: it checks the definition of done, pushes and opens the PR.',
  );
  process.exit(2);
}

process.exit(0);
