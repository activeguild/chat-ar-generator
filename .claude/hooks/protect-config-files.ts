// PreToolUse(Edit|Write|MultiEdit|NotebookEdit): 品質ゲート・ハーネスを決めるファイル（protected-paths.ts）の変更は、ユーザーの確認を挟む。
// テストやゲートを通すために設定を緩める変更が、気づかれずに入るのを防ぐ。
//
// Bash は見ない。コマンドの文字列からは書き込みかどうかを正確に判定できず、読むだけ・実行するだけのコマンドにも確認が頻繁に出ていた。
// 保護対象への Bash の書き込みは settings.json の sandbox（denyWrite）が止め、変更の承認は CI の protected-files（PR のラベル）で人が行う
import { readFileSync } from 'node:fs';
import { isProtectedPath } from './protected-paths.ts';
import { toolInput } from './tool-input.ts';

export const ASK_REASON =
  '品質ゲートの設定ファイルです。テストやゲートを通すための変更ではないことを確認してください。';

/** フックの入力（JSON 文字列）を受け取り、確認を挟むべき操作かを返す */
export function isProtected(input: string): boolean {
  const { file_path, notebook_path } = toolInput(input);
  const path = file_path ?? notebook_path;
  return typeof path === 'string' && isProtectedPath(path);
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
