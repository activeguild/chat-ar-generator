// PreToolUse(Edit|Write|MultiEdit|NotebookEdit|Bash): 品質ゲート・ハーネスを決めるファイル（protected-paths.ts）の変更は、ユーザーの確認を挟む。
// テストやゲートを通すために設定を緩める変更が、気づかれずに入るのを防ぐ。
//
// Bash は、ハーネス（isBashGuardedPath: .claude 配下のフック・settings・skills・agents・rules・検証の記録、CLAUDE.md、.claude そのもの）の
// パスがコマンドに現れるときだけ確認する。それ以外の保護対象への Bash の書き込みは、CI の protected-files
// （PR の harness-change-approved ラベル）で人が承認する。コマンドの文字列からは書き込みかどうかを正確に判定できないため。
// 文字列の検査なので、パスを文字列に出さない書き方（名前の途中の glob・変数・ブレース展開で名前の途中を分ける、
// 書き換えるスクリプトをファイルに書いてから実行する、git apply などでまとめて書き換える）は検出できない。
// コマンド全体が読み取りだけ（read-only-command.ts の許可リスト）なら、ハーネスのパスを含んでも確認しない。
// sandbox の denyWrite は、実行環境（Linux では bubblewrap）が無いと効かず、保護対象の一部しか覆っていないので頼らない
import { readFileSync } from 'node:fs';
import { isBashGuardedPath, isProtectedPath } from './protected-paths.ts';
import { isReadOnlyCommand } from './read-only-command.ts';
import { toolInput } from './tool-input.ts';

export const ASK_REASON =
  '品質ゲートの設定ファイルです。テストやゲートを通すための変更ではないことを確認してください。';

const TOKEN_SEPARATOR = /[\s;&|<>()`=,:{}]/;
const MAX_CODE_POINT = 0x10ffff;
// `curl -o.claude/settings.json`・`git -C.claude` のように、短いオプションの直後に空白なしでパスを続ける書き方
const SHORT_OPTION = /^-[a-z]/i;

// ファイルシステムは `//`・`/./`・末尾の `/.` を 1 つの `/` と、`x/..` を無いものと同じに扱う。
// `.claude//verification` や `.claude/rules/../settings.json` を、そのままの形で比べると見落とす。
// 正規表現の置換を繰り返すと、区切りの無い長いトークン（base64 の塊など）で時間が 2 乗に増え、フックの timeout を超える。
// 段に分けて 1 回で畳む
function normalizePath(path: string): string {
  const segments: string[] = [];
  for (const segment of path.split('/')) {
    if (segment === '..') segments.pop();
    else if (segment !== '' && segment !== '.') segments.push(segment);
  }
  return segments.join('/');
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

// 0x10FFFF を超える値は文字に戻せない（String.fromCodePoint が例外を投げ、フックごと止まる）ので、書かれたまま残す
function decodeEscape(sequence: string, code: string): string {
  const codePoint = /^[0-7]/.test(code)
    ? Number.parseInt(code, 8)
    : Number.parseInt(code.slice(1), 16);
  return codePoint > MAX_CODE_POINT ? sequence : String.fromCodePoint(codePoint);
}

// シェルは行継続（`\` と改行）・引用符（`$'…'` `$"…"` を含む）・バックスラッシュを取り除く。
// `.claude/'settings.local.json'` や `.claude/sett\<改行>ings.json` を、そのままの形で比べると見落とす
function unquote(command: string): string {
  return decodeAnsiC(command).replace(/\\\n|\$?['"\\]/g, '');
}

function isBashGuardedToken(token: string): boolean {
  return (
    isBashGuardedPath(normalizePath(token)) ||
    isBashGuardedPath(normalizePath(token.replace(SHORT_OPTION, '')))
  );
}

/** フックの入力（JSON 文字列）を受け取り、確認を挟むべき操作かを返す */
export function isProtected(input: string): boolean {
  const { file_path, notebook_path, command } = toolInput(input);
  const path = file_path ?? notebook_path;
  if (typeof path === 'string') return isProtectedPath(normalizePath(path));
  return (
    typeof command === 'string' &&
    unquote(command).split(TOKEN_SEPARATOR).some(isBashGuardedToken) &&
    !isReadOnlyCommand(command)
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
