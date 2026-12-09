// 品質ゲート・ハーネスを決めるファイルの一覧（一元管理）。
// protect-config-files.ts（Edit / Write の確認と、コミット前から効くものへの Bash の確認）と scripts/check-protected-changes.ts（CI の差分チェック）が同じ一覧を使う。
// 足す・外すはここだけ。変更は CODEOWNERS のレビューと、CI の保護対象チェック（PR のラベル）で人の承認を挟む
// 大文字・小文字は区別しない（macOS など、区別しないファイルシステムでは同じファイルを指す）
export const PROTECTED_PATHS: RegExp[] = [
  /(^|\/)vitest\.config\.ts$/i,
  /(^|\/)biome\.json$/i,
  /(^|\/)mutator\.config\.ts$/i,
  /(^|\/)mutator\.accepted\.json$/i,
  /(^|\/)tsconfig\.json$/i,
  /(^|\/)package\.json$/i,
  /(^|\/)pnpm-lock\.yaml$/i,
  /(^|\/)next\.config\.ts$/i,
  /(^|\/)vercel\.json$/i,
  /(^|\/)\.node-version$/i,
  /(^|\/)mutators\//i,
  /(^|\/)scripts\//i,
  /(^|\/)lint\//i,
  /(^|\/)\.github\/(workflows(\/|$)|CODEOWNERS$|dependabot\.yml$)/i,
  /(^|\/)CODEOWNERS$/i,
  /(^|\/)CLAUDE\.md$/i,
  /(^|\/)\.claude\/(settings(\.local)?\.json$|(hooks|agents|skills|rules|verification)(\/|$))/i,
];

// 保護対象のうち、Bash で書き換えるとコミットしなくても今のセッションで効き、戻せば PR の差分にも出ないもの。
// CI のラベルでは承認しきれないので、Bash でも確認を挟む（verification は gitignore 済みで、そもそも PR に出ない）。
// .claude ディレクトリそのものも入れる（消す・退避すると、フックと settings.json がまとめて効かなくなる）
const BASH_GUARDED_PATH =
  /(^|\/)\.claude(\/?$|\/(settings(\.local)?\.json$|(hooks|verification)(\/|$)))/i;

export function isBashGuardedPath(path: string): boolean {
  return BASH_GUARDED_PATH.test(path);
}

export function isProtectedPath(path: string): boolean {
  return PROTECTED_PATHS.some((pattern) => pattern.test(path));
}
