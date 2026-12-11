// PostToolUse(Bash / GitHub MCP): PR を作った直後に、/code-review の実行を促す文脈を Claude に渡す。
// /create-pr を通さずに PR を作ったときも、最後の確認のレビューが抜けないようにするため
import { readFileSync } from 'node:fs';

export const REVIEW_MESSAGE =
  'PR を作りました。CLAUDE.md の開発の流れ「PR 後のコードレビュー」のとおり、最後の確認として、ユーザーに確かめずに `/code-review high`（対象はこの PR の差分）を 1 回実行してください。重大な指摘（important）が出たら、直す前の HEAD の SHA を控えてから直し、検証 → コミット → 修正の差分だけのレビュー（`/code-review high {控えた SHA}..HEAD`。important が 0 になるまで）→ 直した所に関係する QA 項目と P0（QA チェックリストが無ければ `/qa-plan` で作る。Tier none なら QA は無い）→ push の順に進めてください。レビューの前には毎回すべての変更をコミットしてください。important が 0 になるまでドラフトを外さないでください。';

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

const PREFIXES = new Set(['env', 'command']);
const REPO_FLAGS = new Set(['-R', '--repo']);
const HELP_FLAGS = new Set(['--help', '-h']);

/** `VAR=値`・env・command の前置きと、gh の直後の -R / --repo を読み飛ばし、gh のサブコマンド以降を返す */
function ghArgs(tokens: string[]): string[] | undefined {
  let start = 0;
  while (/^\w+=/.test(tokens[start] ?? '') || PREFIXES.has(tokens[start] ?? '')) start += 1;
  if (tokens[start] !== 'gh') return undefined;
  let rest = tokens.slice(start + 1);
  for (let head = rest[0]; head !== undefined; head = rest[0]) {
    if (REPO_FLAGS.has(head)) rest = rest.slice(2);
    else if (head.startsWith('--repo=')) rest = rest.slice(1);
    else break;
  }
  return rest;
}

function createsByCommand(command: string): boolean {
  // heredoc の本文は実行されるコマンドではないので、<< より後ろは見ない
  const [executed = ''] = command.split('<<');
  return executed.split(/&&|\|\||[;|\n()]/).some((segment) => {
    const tokens = segment
      .trim()
      .split(/\s+/)
      .map((token) => token.replace(/^['"]|['"]$/g, ''));
    const args = ghArgs(tokens);
    if (args === undefined || args.some((token) => HELP_FLAGS.has(token))) return false;
    if (args[0] === 'pr') return args[1] === 'create';
    return args[0] === 'api' && createsByGhApi(args);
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
