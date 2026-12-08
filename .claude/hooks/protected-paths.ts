// 品質ゲート・ハーネスを決めるファイルの一覧（一元管理）。
// protect-config-files.ts（Edit / Write / Bash の確認）と scripts/check-protected-changes.ts（CI の差分チェック）が同じ一覧を使う。
// 足す・外すはここだけ。変更は CODEOWNERS のレビューと、CI の保護対象チェック（PR のラベル）で人の承認を挟む
export const PROTECTED_PATHS: RegExp[] = [
  /(^|\/)vitest\.config\.ts$/,
  /(^|\/)biome\.json$/,
  /(^|\/)mutator\.config\.ts$/,
  /(^|\/)mutator\.accepted\.json$/,
  /(^|\/)tsconfig\.json$/,
  /(^|\/)package\.json$/,
  /(^|\/)pnpm-lock\.yaml$/,
  /(^|\/)next\.config\.ts$/,
  /(^|\/)vercel\.json$/,
  /(^|\/)\.node-version$/,
  /(^|\/)mutators\//,
  /(^|\/)scripts\//,
  /(^|\/)lint\//,
  /(^|\/)\.github\/(workflows(\/|$)|CODEOWNERS$|dependabot\.yml$)/,
  /(^|\/)CODEOWNERS$/,
  /(^|\/)CLAUDE\.md$/,
  /(^|\/)\.claude\/(settings(\.local)?\.json$|(hooks|agents|skills|rules|verification)(\/|$))/,
];

export function isProtectedPath(path: string): boolean {
  return PROTECTED_PATHS.some((pattern) => pattern.test(path));
}
