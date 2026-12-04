// Stop: コードを編集した後に検証（lint / typecheck / test:coverage）を実行しないまま終えようとしたら止める（応答ごとに 1 回まで）。
// 仕様書（docs/specs/）と学び（docs/learnings/）の Markdown は pnpm lint が形を検査するので、編集した後に pnpm lint だけを求める。
// CLAUDE.md の「NO COMPLETION CLAIMS WITHOUT FRESH VERIFICATION EVIDENCE」は文書だけでは守られないため。
//
// 検査しないもの（止めなくても「検証済み」とは限らない）:
// - Bash（sed・リダイレクトなど）での編集。編集として数えるのは Edit / Write / MultiEdit / NotebookEdit だけ
// - プロジェクトの外（スクラッチパッド・/tmp）の編集と、仕様書・学び以外の Markdown（.md / .markdown）の編集
// - 検証の成否。失敗した結果を報告して終えるのは正しい終わり方なので、実行したかだけを見る。
//   tool_result を見ないので、拒否・中断されて実行されなかった Edit やコマンドも「実行した」と数える
// - サブエージェントの編集・検証。別の transcript に残るので見えない。同じ transcript に書かれた行（isSidechain）は読み飛ばす
// - mutation:diff と build。verify-completion と CI に任せる
// - 実行されなかった呼び出し。`false && pnpm check` や、閉じていない引用符でシェルが拒否したコマンドの中の pnpm check も数える
// - `pnpm -C <dir> check`・`pnpm -s check` などオプションを挟んだ呼び出しと、`timeout 900 pnpm check`・`time`・`env`・`nice`・
//   `(pnpm check)`・`pnpm check &` など前後に別の文法がある呼び出し（数えずに止める側に倒れる）
// - コマンドを実行したディレクトリ。`cd /tmp/other && pnpm check` も、このプロジェクトの検証として数える
// - シェルの文法の細部。行継続・引用符・`#` のコメントは除き、heredoc（<<）より後ろは数えないが、それ以上は解釈しない。
//   heredoc の後ろで実行した pnpm check や、`$((1<<2))`・コメントの中のアポストロフィ（# don't）の後ろは数えない（止める側に倒れる）
// - シンボリックリンクや大文字・小文字の違いで、編集先のパスと CLAUDE_PROJECT_DIR の表記が違う場合（プロジェクトの外とみなす）
// - pnpm check や `pnpm lint && pnpm typecheck` が途中で失敗し、後ろが実行されなかったこと（呼び出しがあれば実行したとみなす）
// - transcript の形の変化。tool_use を 1 つも読めなくなると、黙って止めなくなる。
//   transcript 全体を 1 つの文字列として読むので、数百 MB を超えると読めずに止めない（exit 1 で知らせる。100 MB で 1 秒以内に終わることは確かめた）
// - 巻き戻し（rewind）で捨てた会話の編集・検証。transcript に残るので、捨てた側の編集も数える
// - worktree の中の仕様書・学び（.claude/worktrees/<name>/docs/specs/ など）。プロジェクト直下の docs/specs/・docs/learnings/ だけを対象とみなす
// - プロジェクトの中の、gitignore された作業用のファイル（tmp/ など）。編集すれば 3 つとも求める
// - ユーザーが `!` で実行したコマンド。数えないので、実行済みでも 1 回止まる
//
// Stop は応答ごとに起きる。検証していない編集が残っている限り、応答ごとに 1 回は止める

import { readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

// pnpm check は lint / typecheck / test:coverage / build をまとめて実行する（package.json）
const CHECK_ALL = 'check';
const CHECKS = ['lint', 'typecheck', 'test:coverage'];
const LINTED_MARKDOWN_CHECKS = ['lint'];
const LINTED_MARKDOWN_DIRS = [`docs${sep}specs${sep}`, `docs${sep}learnings${sep}`];
const MARKDOWN = /\.(md|markdown)$/i;

// heredoc の本文（スクリプトに書き出す内容）は実行されない。本文の終わりは区切りの書き方が多様で
// 正しく解釈しきれないため、<< より後ろはすべて捨てる。<<< （here-string）は heredoc ではない
const HEREDOC = /(?<!<)<<(?!<)[\s\S]*/;
const LINE_CONTINUATION = /\\\n/g;
const COMMENT = /(?<=^|\s)#[^\n]*/g;
// 引用符の中の文字列（コミットメッセージ・grep のパターン）は、呼び出しとして数えない
const QUOTED = /"(?:[^"\\]|\\.)*"|'[^']*'/g;
const SEPARATOR = /&&|\|\|?|;|\n/;
// 先頭の環境変数の代入（CI=1）を許す。lint:fix や check:foo は別のスクリプトなので、名前は空白までを取る
const INVOCATION = /^\s*(?:\w+=\S*\s+)*pnpm\s+(?:run\s+)?(\S+)(.*)/;
const REDIRECT = /(?:&|\d*)>>?&?\s*\S+|<\s*\S+/g;

type ToolUse = { name: unknown; input: Record<string, unknown> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function toolUses(line: string): ToolUse[] {
  try {
    const entry: unknown = JSON.parse(line);
    const content =
      isRecord(entry) && entry.isSidechain !== true && isRecord(entry.message)
        ? entry.message.content
        : undefined;
    if (!Array.isArray(content)) return [];
    return content.filter(
      (block): block is ToolUse =>
        isRecord(block) && block.type === 'tool_use' && isRecord(block.input),
    );
  } catch {
    return [];
  }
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

/** シェルのコマンドから、引数を付けずに呼び出した pnpm のスクリプト名を返す。対象を絞った実行は数えない */
export function invokedScripts(command: string): string[] {
  return command
    .replace(LINE_CONTINUATION, ' ')
    .replace(HEREDOC, '')
    .replace(QUOTED, '""')
    .replace(COMMENT, '')
    .split(SEPARATOR)
    .flatMap((segment) => {
      const match = INVOCATION.exec(segment);
      if (!match) return [];
      return String(match[2]).replace(REDIRECT, '').trim() === '' ? [String(match[1])] : [];
    });
}

/** transcript（JSONL）を受け取り、編集の後に実行されていない検証コマンドを返す */
export function missingChecks(transcript: string, projectDir: string): string[] {
  const uses = transcript.split('\n').flatMap(toolUses);
  const invoked = uses.map((use) =>
    use.name === 'Bash' && typeof use.input.command === 'string'
      ? invokedScripts(use.input.command)
      : [],
  );
  const ranAfter = (index: number, script: string) =>
    invoked
      .slice(index + 1)
      .some((scripts) => scripts.includes(script) || scripts.includes(CHECK_ALL));

  return CHECKS.filter((script) => {
    const lastEdit = uses.findLastIndex((use) => requiredChecks(use, projectDir).includes(script));
    return lastEdit !== -1 && !ranAfter(lastEdit, script);
  }).map((script) => `pnpm ${script}`);
}

/**
 * Stop フックの入力（JSON 文字列）を受け取り、止めるときはその判定を返す。止めないときは null。
 * projectDir は CLAUDE_PROJECT_DIR。無ければ入力の cwd を使う。判定できないときは例外にする
 */
export function stopDecision(
  raw: string,
  projectDir: string | undefined,
): { decision: 'block'; reason: string } | null {
  const input: unknown = JSON.parse(raw);
  if (!isRecord(input)) throw new Error('Stop フックの入力が JSON のオブジェクトではありません');
  // stop_hook_active は、このフックで一度止めた後の Stop。もう一度止めると終われなくなる
  if (input.stop_hook_active === true) return null;
  const dir = projectDir ?? input.cwd;
  if (typeof input.transcript_path !== 'string' || typeof dir !== 'string') {
    throw new Error('Stop フックの入力に transcript_path か cwd がありません');
  }

  const missing = missingChecks(readFileSync(input.transcript_path, 'utf8'), dir);
  if (missing.length === 0) return null;
  return {
    decision: 'block',
    reason: `【完了前検証】このセッションでコードや仕様書を編集した後に、次の検証をまだ実行していません: ${missing.join(', ')}。verify-completion スキルの手順で実行し、結果を確かめてから終えてください。失敗した場合や実行できない理由がある場合は、その結果・理由をユーザーに伝えて終えてください。`,
  };
}

try {
  const decision = stopDecision(readFileSync(0, 'utf8'), process.env.CLAUDE_PROJECT_DIR);
  if (decision) process.stdout.write(JSON.stringify(decision));
} catch (error) {
  // 判定できないときは止めない。exit 0 の stderr は表示されないので、exit 1（止めないエラー）で検査が外れたことを見せる
  console.error('完了前検証のフックが判定できませんでした（止めません）:', error);
  process.exitCode = 1;
}
