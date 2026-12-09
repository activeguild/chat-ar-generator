// Stop: コードを編集した後に、検証（lint / typecheck / test:coverage）が「いまの作業ツリーで成功した」記録が無ければ止める（応答ごとに 1 回まで）。
// 仕様書（docs/specs/）と学び（docs/learnings/）の Markdown は pnpm lint が形を検査するので、編集した後に lint の成功だけを求める。
// CLAUDE.md の「NO COMPLETION CLAIMS WITHOUT FRESH VERIFICATION EVIDENCE」は文書だけでは守られないため。
//
// 判定の根拠は transcript のコマンド文字列ではなく、`pnpm verify`（run-verified.ts）が残した実行記録（verification-record.ts）。
// 記録は「終了コード 0」「作業ツリーの指紋が現在と同じ」を満たすものだけが成功。次は成功にならず、理由を分けて知らせる:
// 未実行 / 失敗（終了コード付き）/ タイムアウト / 検証後にファイルが変わった（再検証が必要）/ 記録が壊れている
// したがって `false && pnpm check` のように「文字列だけある」呼び出しや、`pnpm lint` の直接実行・サブエージェントの
// 「検証しました」という報告は、記録が無いので未検証。サブエージェントの編集も（transcript に出ていれば）検証を求める。
//
// フック自体の障害（transcript を読めない・解釈できない・記録が壊れている・git が使えない）は、止めずに通すのではなく
// 【Stop フック障害】として 1 回止め、検証の失敗と区別して理由を出す。stop_hook_active のときは止めない（終われなくなるため）。
// node 自体が起動できない場合だけは、settings.json のラッパーが exit 1（止めない）で知らせる
//
// 検査しないもの（記録があっても「検証済み」の範囲外）:
// - Bash（sed・リダイレクトなど）での編集の検出。編集として数えるのは Edit / Write / MultiEdit / NotebookEdit だけ
//   （ただし指紋は Bash での変更でも変わるので、編集を 1 つでも数えた後は、Bash の変更も含めて再検証を求める）
// - プロジェクトの外の編集と、仕様書・学び以外の Markdown の編集。gitignore された作業用ファイル（tmp/ など）の変更は指紋に入らない
// - mutation:diff。verify-completion と /create-pr の Step 9（Ready の前）に任せる。CI では PR の差分を動かさず、全体を隔週で動かすだけ
//   （docs/specs/ci-minutes-reduction.md）。build は `pnpm verify` が実行・記録するが、Stop では求めない
// - 記録の偽造。記録は同じ権限のファイルで、.claude/verification/ の編集は確認を挟むが、最終的な根拠は CI
// - 巻き戻し（rewind）で捨てた会話の編集。transcript に残るので、捨てた側の編集も数える

import { readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import {
  judge,
  type RunRecord,
  readRecords,
  treeFingerprint,
  type Verdict,
} from './verification-record.ts';

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

const CHECKS = ['lint', 'typecheck', 'test:coverage'];
const LINTED_MARKDOWN_CHECKS = ['lint'];
const LINTED_MARKDOWN_DIRS = [`docs${sep}specs${sep}`, `docs${sep}learnings${sep}`];
const MARKDOWN = /\.(md|markdown)$/i;

type ToolUse = { name: unknown; input: Record<string, unknown> };
export type Decision = { decision: 'block'; reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** transcript の 1 行から tool_use を取り出す。JSON として読めない行は例外（解析できないものを「編集なし」にしない） */
function toolUses(line: string): ToolUse[] {
  if (line.trim() === '') return [];
  let entry: unknown;
  try {
    entry = JSON.parse(line);
  } catch {
    throw new Error('transcript に JSON として読めない行があります');
  }
  const content = isRecord(entry) && isRecord(entry.message) ? entry.message.content : undefined;
  if (!Array.isArray(content)) return [];
  return content.filter(
    (block): block is ToolUse =>
      isRecord(block) && block.type === 'tool_use' && isRecord(block.input),
  );
}

/** 編集のツール呼び出しを受け取り、その後に必要な検証のスクリプト名を返す。検証の要らない操作は [] */
export function requiredChecks({ name, input }: ToolUse, projectDir: string): string[] {
  if (typeof name !== 'string' || !EDIT_TOOLS.has(name)) return [];
  const path = input.file_path ?? input.notebook_path;
  if (typeof path !== 'string') return [];
  const fromProject = relative(projectDir, resolve(projectDir, path));
  const inProject =
    fromProject !== '' &&
    fromProject !== '..' &&
    !fromProject.startsWith(`..${sep}`) &&
    !isAbsolute(fromProject);
  if (!inProject) return [];
  if (!MARKDOWN.test(path)) return CHECKS;
  return LINTED_MARKDOWN_DIRS.some((dir) => fromProject.startsWith(dir))
    ? LINTED_MARKDOWN_CHECKS
    : [];
}

/** transcript（JSONL）に編集があれば、必要な検証のスクリプト名を返す */
export function requiredFromTranscript(transcript: string, projectDir: string): string[] {
  const needed = new Set(
    transcript
      .split('\n')
      .flatMap(toolUses)
      .flatMap((use) => requiredChecks(use, projectDir)),
  );
  return CHECKS.filter((script) => needed.has(script));
}

function describe(script: string, verdict: Exclude<Verdict, { ok: true }>): string {
  switch (verdict.reason) {
    case 'never':
      return `pnpm ${script}: 実行した記録がありません`;
    case 'failed':
      return `pnpm ${script}: 失敗しました（終了コード ${verdict.exitCode}）`;
    case 'timeout':
      return `pnpm ${script}: タイムアウトしました`;
    case 'error':
      return `pnpm ${script}: 結果を確認できませんでした（終了コード不明・実行中に作業ツリーが変わった等）`;
    case 'stale':
      return `pnpm ${script}: 最後の変更より後に成功した記録がありません（直近の結果: ${verdict.lastStatus}。変更後に再検証が必要です）`;
  }
}

/** 必要な検証のうち、いまの作業ツリーで成功した記録が無いものを、理由つきで返す */
export function unverified(required: string[], records: RunRecord[], treeHash: string): string[] {
  return required.flatMap((script) => {
    const verdict = judge(records, script, treeHash);
    return verdict.ok ? [] : [describe(script, verdict)];
  });
}

/**
 * Stop フックの入力（JSON 文字列）を受け取り、止めるときはその判定を返す。止めないときは null。
 * projectDir は CLAUDE_PROJECT_DIR。無ければ入力の cwd を使う。判定できないときは例外にする
 */
export function stopDecision(
  raw: string,
  projectDir: string | undefined,
  fingerprint: (dir: string) => string = treeFingerprint,
): Decision | null {
  const input: unknown = JSON.parse(raw);
  if (!isRecord(input)) throw new Error('Stop フックの入力が JSON のオブジェクトではありません');
  // stop_hook_active は、このフックで一度止めた後の Stop。もう一度止めると終われなくなる
  if (input.stop_hook_active === true) return null;
  const dir = projectDir ?? input.cwd;
  if (typeof input.transcript_path !== 'string' || typeof dir !== 'string') {
    throw new Error('Stop フックの入力に transcript_path か cwd がありません');
  }

  const required = requiredFromTranscript(readFileSync(input.transcript_path, 'utf8'), dir);
  if (required.length === 0) return null;
  const problems = unverified(required, readRecords(dir), fingerprint(dir));
  if (problems.length === 0) return null;
  return {
    decision: 'block',
    reason: `【完了前検証】このセッションでコードや仕様書を編集しましたが、いまの状態で成功した検証の記録がありません。\n${problems.join('\n')}\n検証は \`pnpm verify\`（verify-completion スキル）で実行してください。実行した結果だけが記録され、コマンドを呼んだだけ・サブエージェントの報告だけでは検証済みになりません。失敗した場合や実行できない理由がある場合は、その結果・理由をユーザーに伝えて終えてください。`,
  };
}

/** 判定できなかったとき（フックの障害）に返す判定。検証の失敗と区別できる見出しを付ける */
export function failureDecision(error: unknown): Decision {
  const message = error instanceof Error ? error.message : String(error);
  return {
    decision: 'block',
    reason: `【Stop フック障害】完了前検証のフックが判定できませんでした（検証が失敗したのではありません）: ${message}\nフックの障害は検証済みとみなしません。原因（transcript・.claude/verification/・git・node の状態）を確かめて直すか、直せないことをユーザーに伝えて終えてください。`,
  };
}

/** stdin の全文を受け取り、stdout に出す文字列を返す（出さないときは空） */
export function run(
  stdin: string,
  projectDir: string | undefined,
  fingerprint: (dir: string) => string = treeFingerprint,
): string {
  try {
    const decision = stopDecision(stdin, projectDir, fingerprint);
    return decision ? JSON.stringify(decision) : '';
  } catch (error) {
    console.error('完了前検証のフックが判定できませんでした:', error);
    return JSON.stringify(failureDecision(error));
  }
}

try {
  const output = run(readFileSync(0, 'utf8'), process.env.CLAUDE_PROJECT_DIR);
  if (output) process.stdout.write(output);
} catch (error) {
  // stdin を読めなかったとき。入力が無いので stop_hook_active は分からないが、障害として 1 回は止める
  console.error('完了前検証のフックが stdin を読めませんでした:', error);
  process.stdout.write(JSON.stringify(failureDecision(error)));
}
