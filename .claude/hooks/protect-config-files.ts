// PreToolUse(Edit|Write|MultiEdit|NotebookEdit|Bash): 品質ゲート・ハーネスを決めるファイル（protected-paths.ts）の変更は、ユーザーの確認を挟む。
// テストやゲートを通すために設定を緩める変更が、気づかれずに入るのを防ぐ。
//
// Bash は、コミット前から効く保護対象（isBashGuardedPath: フック・settings.json・settings.local.json・検証の記録と、.claude そのもの）の
// パスがコマンドに現れるときだけ確認する。それ以外の保護対象への Bash の書き込みは、CI の protected-files
// （PR の harness-change-approved ラベル）で人が承認する。コマンドの文字列からは書き込みかどうかを正確に判定できず、
// 読むだけ・実行するだけのコマンドにも確認が頻繁に出ていたため。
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
  let current = path.replace(/\/(\.?\/)+/g, '/');
  // `a/b/../../` のように重なると 1 回の置換では消えきらないので、変わらなくなるまで繰り返す
  for (;;) {
    const next = current.replace(/[^/]+\/\.\.(\/|$)/, '');
    if (next === current) return current;
    current = next;
  }
}

// シェルは行継続（`\` と改行）・引用符（`$'…'` `$"…"` を含む）・バックスラッシュを取り除く。
// `.claude/'settings.local.json'` や `.claude/sett\<改行>ings.json` を、そのままの形で比べると見落とす
function unquote(command: string): string {
  return command.replace(/\\\n|\$?['"\\]/g, '');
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
