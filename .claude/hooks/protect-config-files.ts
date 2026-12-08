// PreToolUse(Edit|Write|MultiEdit|NotebookEdit|Bash): 品質ゲート・ハーネスを決めるファイル（protected-paths.ts）の変更は、ユーザーの確認を挟む。
// テストやゲートを通すために設定を緩める変更が、気づかれずに入るのを防ぐ。
//
// Bash は、コマンドに保護対象のパスが現れ、かつ読み取り専用でないとき（sed -i・リダイレクト・tee・cp / mv / rm・
// python / node の書き換えなど）に確認する。これは文字列の検査であり、境界ではない。検出できないもの:
// - パスを文字列に出さない書き換え（変数・glob・`cd scripts && sed -i x.ts`・書き換えるスクリプトをファイルに書いてから実行）
// - 確認を挟んだ後の内容（承認は人の判断）
// 抜け道は、権限設定（settings.json の permissions / sandbox）、CODEOWNERS、CI の保護対象チェック（check-protected-changes）で塞ぐ
import { readFileSync } from 'node:fs';
import { isProtectedPath } from './protected-paths.ts';
import { toolInput } from './tool-input.ts';

export const ASK_REASON =
  '品質ゲートの設定ファイルです。テストやゲートを通すための変更ではないことを確認してください。';

const TOKEN_SEPARATOR = /[\s;&|<>()'"`=,]+/;
const SEGMENT_SEPARATOR = /&&|\|\|?|;|\n/;
const READ_ONLY_COMMANDS = new Set([
  'cat',
  'ls',
  'grep',
  'rg',
  'head',
  'tail',
  'wc',
  'diff',
  'stat',
  'file',
  'less',
  'echo',
  'test',
  '[',
]);
const READ_ONLY_GIT = new Set([
  'diff',
  'log',
  'show',
  'status',
  'blame',
  'ls-files',
  'check-ignore',
]);
// 出力先が /dev/null や fd の付け替え（2>&1）のものは書き込みではない
const WRITING_REDIRECT = /(?<![<\d&])\d*>>?(?!&|\s*\/dev\/null)/;
const ENV_ASSIGNMENT = /^\w+=/;

function isReadOnlySegment(segment: string): boolean {
  if (WRITING_REDIRECT.test(segment)) return false;
  const words = segment
    .trim()
    .split(/\s+/)
    .filter((word) => !ENV_ASSIGNMENT.test(word));
  const [command, subcommand] = words;
  if (command === undefined) return true;
  if (command === 'git') return READ_ONLY_GIT.has(String(subcommand));
  if (command === 'sed')
    return !words.some((word) => /^-[a-zA-Z]*i/.test(word) || word === '--in-place');
  return READ_ONLY_COMMANDS.has(command);
}

/** Bash のコマンドが、保護対象のパスを含み、かつ読み取り専用でないか */
export function bashTouchesProtected(command: string): boolean {
  const mentions = command.split(TOKEN_SEPARATOR).some((token) => isProtectedPath(token));
  if (!mentions) return false;
  // パイプの先に tee があるなど、区切りで分けると見えなくなるものを先に見る
  return !command.replace(/\\\n/g, ' ').split(SEGMENT_SEPARATOR).every(isReadOnlySegment);
}

/** フックの入力（JSON 文字列）を受け取り、確認を挟むべき操作かを返す */
export function isProtected(input: string): boolean {
  const { file_path, notebook_path, command } = toolInput(input);
  const path = file_path ?? notebook_path;
  if (typeof path === 'string' && isProtectedPath(path)) return true;
  return typeof command === 'string' && bashTouchesProtected(command);
}

if (isProtected(readFileSync(0, 'utf8'))) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'ask',
        permissionDecisionReason: ASK_REASON,
      },
    }),
  );
}
