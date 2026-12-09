// 品質ゲート・ハーネスを決めるファイルの一覧（一元管理）。
// protect-config-files.ts（Edit / Write の確認と、ハーネスへの Bash の確認）と scripts/check-protected-changes.ts（CI の差分チェック）が同じ一覧を使う。
// 足す・外すはここだけ。変更は CODEOWNERS のレビューと、CI の保護対象チェック（PR のラベル）で人の承認を挟む
// 大文字・小文字は区別しない（macOS など、区別しないファイルシステムでは同じファイルを指す）

// .claude 配下の保護対象（ハーネス）・CLAUDE.md・.claude そのものは、Bash で書き換えるとコミットしなくても今のセッションで効き、
// 戻せば PR の差分にも出ないので、CI のラベルでは承認しきれない。Bash でも確認を挟む（isBashGuardedPath。読み取りだけのコマンドは除く: read-only-command.ts）。
// .claude そのもの（消す・退避すると、フックと settings.json がまとめて効かなくなる）は、
// Edit / Write の対象にも CI の差分にもならないので PROTECTED_PATHS には入れない。
// 直後の段が glob（`.claude/*`・`.claude/?ooks`・`.claude/[h]ooks`、bash の extglob `.claude/!(x)`・`@(…)`・`+(…)`、zsh の `^x`）のものも、
// 配下をまとめて指しうるので .claude そのものと同じに扱う
const CLAUDE_HARNESS_PATH =
  /(^|\/)\.claude\/(settings(\.local)?\.json$|(hooks|agents|skills|rules|verification)(\/|$))/i;
const CLAUDE_MD = /(^|\/)CLAUDE\.md$/i;
const CLAUDE_DIR = /(^|\/)\.claude(\/?$|\/[*?[@!+^])/i;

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
  CLAUDE_MD,
  CLAUDE_HARNESS_PATH,
];

export function isBashGuardedPath(path: string): boolean {
  return CLAUDE_HARNESS_PATH.test(path) || CLAUDE_MD.test(path) || CLAUDE_DIR.test(path);
}

export function isProtectedPath(path: string): boolean {
  return PROTECTED_PATHS.some((pattern) => pattern.test(path));
}
