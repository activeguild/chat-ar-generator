// PreToolUse(Edit|Write): 品質ゲートを決めるファイルの変更は、ユーザーの確認を挟む。
// テストやゲートを通すために設定を緩める変更が、気づかれずに入るのを防ぐ
import { readFileSync } from 'node:fs';
import { toolInput } from './tool-input.ts';

const PROTECTED = [
  /(^|\/)vitest\.config\.ts$/,
  /(^|\/)biome\.json$/,
  /(^|\/)mutator\.config\.ts$/,
  /(^|\/)mutator\.accepted\.json$/,
  /(^|\/)tsconfig\.json$/,
  /(^|\/)package\.json$/,
  /(^|\/)next\.config\.ts$/,
  /(^|\/)vercel\.json$/,
  /(^|\/)mutators\//,
  /(^|\/)scripts\//,
  /(^|\/)lint\//,
  /(^|\/)\.github\/workflows\//,
  /(^|\/)\.claude\/(settings\.json$|hooks\/)/,
];

export const ASK_REASON =
  '品質ゲートの設定ファイルです。テストやゲートを通すための変更ではないことを確認してください。';

/** フックの入力（JSON 文字列）を受け取り、確認を挟むべきファイルかを返す */
export function isProtected(input: string): boolean {
  const filePath = toolInput(input).file_path;
  return typeof filePath === 'string' && PROTECTED.some((pattern) => pattern.test(filePath));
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
