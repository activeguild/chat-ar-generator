// PreToolUse(Edit|Write|MultiEdit|NotebookEdit|Bash): 品質ゲート・ハーネスを決めるファイル（protected-paths.ts）の変更は、ユーザーの確認を挟む。
// テストやゲートを通すために設定を緩める変更が、気づかれずに入るのを防ぐ。
//
// Bash は、.claude 配下の保護対象（isBashGuardedPath: フック・settings・skills・agents・rules・検証の記録）と .claude そのものの
// パスがコマンドに現れるときだけ確認する。それ以外の保護対象への Bash の書き込みは、CI の protected-files
// （PR の harness-change-approved ラベル）で人が承認する。コマンドの文字列からは書き込みかどうかを正確に判定できないため。
// 文字列の検査なので、パスを文字列に出さない書き方（glob・変数・ブレース展開で名前の途中を分ける）は検出できない。
// sandbox の denyWrite は、実行環境（Linux では bubblewrap）が無いと効かず、保護対象の一部しか覆っていないので頼らない
import { readFileSync } from 'node:fs';
import { isBashGuardedPath, isProtectedPath } from './protected-paths.ts';
import { toolInput } from './tool-input.ts';

export const ASK_REASON =
  '品質ゲートの設定ファイルです。テストやゲートを通すための変更ではないことを確認してください。';

const TOKEN_SEPARATOR = /[\s;&|<>()`=,:{}]/;

// ファイルシステムは `//` と `/./` を 1 つの `/` と、`x/..` を無いものと同じに扱う。
// `.claude//verification` や `.claude/rules/../settings.json` を、そのままの形で比べると見落とす
function normalizePath(path: string): string {
  // 末尾の `/.` もそのディレクトリ自身（`cp -r x/. .claude/.`）
  let current = path.replace(/\/(\.?\/)+/g, '/').replace(/\/\.$/, '');
  // `a/b/../../` のように重なると 1 回の置換では消えきらないので、変わらなくなるまで繰り返す
  for (;;) {
    const next = current.replace(/[^/]+\/\.\.(\/|$)/, '');
    if (next === current) return current;
    current = next;
  }
}

// `$'…'` の中のエスケープ（`\x73`・`\163`・`\u0073`・`\U00000073`）は、シェルが文字に戻してから使う
function decodeAnsiC(command: string): string {
  return command.replace(/\$'((?:[^'\\]|\\.)*)'/g, (_quoted, body: string) =>
    body.replace(
      /\\(x[0-9a-fA-F]{1,2}|u[0-9a-fA-F]{1,4}|U[0-9a-fA-F]{1,8}|[0-7]{1,3})/g,
      decodeEscape,
    ),
  );
}

function decodeEscape(_escape: string, code: string): string {
  return /^[0-7]/.test(code)
    ? String.fromCodePoint(Number.parseInt(code, 8))
    : String.fromCodePoint(Number.parseInt(code.slice(1), 16));
}

// シェルは行継続（`\` と改行）・引用符（`$'…'` `$"…"` を含む）・バックスラッシュを取り除く。
// `.claude/'settings.local.json'` や `.claude/sett\<改行>ings.json` を、そのままの形で比べると見落とす
function unquote(command: string): string {
  return decodeAnsiC(command).replace(/\\\n|\$?['"\\]/g, '');
}

function isBashGuardedToken(token: string): boolean {
  return isBashGuardedPath(normalizePath(token));
}

/** フックの入力（JSON 文字列）を受け取り、確認を挟むべき操作かを返す */
export function isProtected(input: string): boolean {
  const { file_path, notebook_path, command } = toolInput(input);
  const path = file_path ?? notebook_path;
  if (typeof path === 'string') return isProtectedPath(normalizePath(path));
  return (
    typeof command === 'string' && unquote(command).split(TOKEN_SEPARATOR).some(isBashGuardedToken)
  );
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
