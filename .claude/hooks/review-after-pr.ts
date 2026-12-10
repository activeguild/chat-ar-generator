// PostToolUse(Bash / GitHub MCP): PR を作った直後に、/code-review の実行を促す文脈を Claude に渡す。
// /create-pr を通さずに PR を作ったときも、レビューが抜けないようにするため
import { readFileSync } from 'node:fs';

export const REVIEW_MESSAGE =
  'PR を作りました。CLAUDE.md の開発の流れ 5 のとおり、ユーザーに確かめずに続けて `/code-review high`（対象はこの PR の差分）を実行してください。重大な指摘（important）は直して push し、0 になるまで流し直してください。0 になるまでドラフトを外さないでください。';

const PULLS_ENDPOINT = /^\/?repos\/[^/]+\/[^/]+\/pulls$/;
// gh api は本文のフィールドがあると、-X を省いても POST で送る
const BODY_FLAGS = new Set(['-f', '-F', '--field', '--raw-field', '--input']);

function method(tokens: string[]): string | undefined {
  for (const [index, token] of tokens.entries()) {
    if (token === '-X' || token === '--method') return tokens[index + 1]?.toUpperCase();
    const joined = /^(?:-X|--method=)(.+)$/.exec(token);
    if (joined) return joined[1]?.toUpperCase();
  }
  return undefined;
}

function createsByGhApi(tokens: string[]): boolean {
  if (!tokens.some((token) => PULLS_ENDPOINT.test(token))) return false;
  const given = method(tokens);
  return given === undefined ? tokens.some((token) => BODY_FLAGS.has(token)) : given === 'POST';
}

function createsByCommand(command: string): boolean {
  return command.split(/&&|\|\||[;|\n]/).some((segment) => {
    const tokens = segment
      .trim()
      .split(/\s+/)
      .map((token) => token.replace(/^['"]|['"]$/g, ''));
    if (tokens[0] !== 'gh') return false;
    if (tokens[1] === 'pr') return tokens[2] === 'create';
    return tokens[1] === 'api' && createsByGhApi(tokens);
  });
}

/** フックの入力（JSON 文字列）を受け取り、PR を作った呼び出しかを返す */
export function createsPullRequest(input: string): boolean {
  try {
    const { tool_name: name, tool_input: toolInput } = JSON.parse(input);
    if (typeof name !== 'string') return false;
    if (/^mcp__.+__create_pull_request$/.test(name)) return true;
    const command = toolInput?.command;
    return name === 'Bash' && typeof command === 'string' && createsByCommand(command);
  } catch {
    return false;
  }
}

if (createsPullRequest(readFileSync(0, 'utf8'))) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: REVIEW_MESSAGE },
    }),
  );
}
