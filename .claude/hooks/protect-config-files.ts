// PreToolUse(Edit|Write|MultiEdit|NotebookEdit|Bash): 品質ゲート・ハーネスを決めるファイル（protected-paths.ts）の変更は、ユーザーの確認を挟む。
// テストやゲートを通すために設定を緩める変更が、気づかれずに入るのを防ぐ。
//
// Bash は、CI で承認できない保護対象（isLocalOnlyProtectedPath）のパスがコマンドに現れるときだけ確認する。
// 文字列の検査なので、パスを文字列に出さない書き方（glob・ブレース展開の分割・`cd .claude && ...`・変数）は検出できない。
// それ以外の保護対象への Bash の書き込みは、CI の protected-files（PR の harness-change-approved ラベル）で人が承認する。
// コマンドの文字列からは書き込みかどうかを正確に判定できず、読むだけ・実行するだけのコマンドにも確認が頻繁に出ていたため。
// sandbox の denyWrite は、実行環境（Linux では bubblewrap）が無いと効かず、保護対象の一部しか覆っていないので頼らない
import { readFileSync } from 'node:fs';
import { isLocalOnlyProtectedPath, isProtectedPath } from './protected-paths.ts';
import { toolInput } from './tool-input.ts';

export const ASK_REASON =
  '品質ゲートの設定ファイルです。テストやゲートを通すための変更ではないことを確認してください。';

const TOKEN_SEPARATOR = /[\s;&|<>()'"`=,:{}]/;

/** フックの入力（JSON 文字列）を受け取り、確認を挟むべき操作かを返す */
export function isProtected(input: string): boolean {
  const { file_path, notebook_path, command } = toolInput(input);
  const path = file_path ?? notebook_path;
  if (typeof path === 'string') return isProtectedPath(path);
  return (
    typeof command === 'string' && command.split(TOKEN_SEPARATOR).some(isLocalOnlyProtectedPath)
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
