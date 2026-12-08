// PreToolUse(Bash): 取り返しのつかないコマンドを止める。exit 2 + stderr でブロックされる。
//
// これはセキュリティ境界ではなく、うっかりを止める安全網。シェルの文法（変数展開・エイリアス・eval・スクリプト経由・
// base64 など）を文字列の検査で完全に解釈することはできない。境界は settings.json の permissions（deny / ask）と
// sandbox（書き込み先・ネットワークの制限）が担い、このフックはそれと併用する。
// フック自体が動かないときは settings.json のラッパーが exit 2 にして Bash を止める（危険な操作を通さない）
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { toolInput } from './tool-input.ts';

const PROTECTED_BRANCHES = new Set(['main', 'master']);
// `git -C <dir> push` のように git と push の間に入る、値を取るオプション
const GIT_OPTIONS_WITH_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace']);

type Rule = { pattern: RegExp; reason: string };

const VERCEL_REASON =
  'vercel の操作のうち、手元から実行してよいのは dev / build / pull / env pull / env ls / ls / inspect / logs / whoami / help だけです。このプロジェクトはまだデプロイせず、ローカルで検証します。デプロイ・公開・設定の変更が必要なときはユーザーに依頼してください。コマンドの文字列に含めたいだけなら、スクリプトをファイルに書いてから実行してください。';

// vercel の、手元だけで完結する（リモートを変えない）サブコマンド
const VERCEL_SAFE = new Set([
  'dev',
  'build',
  'pull',
  'ls',
  'list',
  'inspect',
  'logs',
  'whoami',
  'help',
]);
const VERCEL_SAFE_ENV = new Set(['pull', 'ls', 'list']);
// vercel をコマンドとして起動する位置。`grep vercel` のような引数としての出現は止めない
const LAUNCHERS = new Set([
  'npx',
  'exec',
  'dlx',
  'pnpm',
  'yarn',
  'bunx',
  'env',
  'time',
  'nohup',
  'xargs',
]);
const ENV_ASSIGNMENT = /^\w+=/;
// `vercel --token x deploy` のように、サブコマンドの前に置ける値を取るオプション
const VERCEL_OPTIONS_WITH_VALUE = new Set([
  '--token',
  '-t',
  '--scope',
  '-S',
  '--team',
  '-T',
  '--cwd',
  '--local-config',
  '-A',
  '--global-config',
  '-Q',
]);

const FORCE_PUSH_HINT =
  '自分の作業ブランチを作り直すときだけ --force-with-lease を使ってください。';

const RULES: Rule[] = [
  {
    pattern: /\bgit\s+reset\s+--hard\b/,
    reason:
      'git reset --hard は禁止されています。変更を退避するなら git stash、ファイルを戻すなら git checkout -- <file> を使ってください。',
  },
  // 改行・`(`・`$(`・バッククォートの後、`time` / `env` / `xargs` の引数、絶対パスで呼ぶ形も止める。
  // `visudo`・`/etc/sudoers`・`sudo-logs` のように、単語の一部になっているものは通す
  {
    pattern: /(^|[^\w.-])sudo(\s|$)/,
    reason:
      'sudo は禁止されています。この環境では不要です。文字列を探したいだけなら Grep ツールを使ってください。',
  },
];

const RM_REASON =
  'ルート・ホーム・カレントの rm -r は禁止されています。消すディレクトリを名前で指定してください（例: rm -rf dist）。';
// -r の後ろに英字以外が続くものは rm の不正なオプション（rm 自体が失敗する）なので数えない
// rm の前に置ける、コマンドを起動するだけの語（`sudo rm`・`FOO=1 rm`・`xargs rm`・`sh -c rm`）。
// それ以外（`git rm -r --cached .` の git など）が先頭なら、その rm は別のコマンドの引数なので対象にしない
const RM_LAUNCHERS = new Set(['sudo', 'env', 'time', 'nohup', 'xargs', 'command', 'exec', 'nice']);
const SHELLS = new Set(['sh', 'bash', 'zsh']);
const RM_TARGETS = new Set(['/', '/*', '~', '~/', '~/*', '.', './', './*', '*']);

// 再帰の指定を、`-rf` / `-fr` / `-r -f` / `-R` / `--recursive` のどの書き方でも見つける。
// 複合コマンド（&& ; | ( ) $() バッククォート 改行）の各部分を別々に見る
function rmViolation(command: string): string | null {
  for (const segment of command.split(/&&|\|\|?|;|\n|\(|\)|`|\$\(/)) {
    const words = [...segment.matchAll(/\S+/g)].map((match) => match[0]);
    const at = words.findIndex(
      (word, index) =>
        !ENV_ASSIGNMENT.test(word) &&
        !RM_LAUNCHERS.has(word) &&
        !SHELLS.has(word) &&
        !(word === '-c' && SHELLS.has(String(words[index - 1]))),
    );
    const [command, ...args] = words.slice(at);
    if (command !== 'rm' && !command?.endsWith('/rm')) continue;
    const recursive = args.some(
      (arg) => arg === '--recursive' || /^-[a-zA-Z]*[rR][a-zA-Z]*$/.test(arg),
    );
    if (recursive && args.some((arg) => RM_TARGETS.has(arg))) return RM_REASON;
  }
  return null;
}

export function currentBranch(): string {
  try {
    return execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

function pushArgs(words: string[]): string[] | null {
  const gitAt = words.indexOf('git');
  if (gitAt === -1) return null;
  let index = gitAt + 1;
  let word = words[index];
  while (word?.startsWith('-')) {
    index += GIT_OPTIONS_WITH_VALUE.has(word) ? 2 : 1;
    word = words[index];
  }
  return word === 'push' ? words.slice(index + 1) : null;
}

function pushViolation(command: string, getBranch: () => string): string | null {
  for (const segment of command.split(/&&|\|\|?|;|\n|\(|\)|`|\$\(/)) {
    const args = pushArgs(segment.trim().split(/\s+/));
    if (!args) continue;

    if (args.some((arg) => arg === '-f' || arg === '--force')) {
      return `force push は禁止されています。${FORCE_PUSH_HINT}`;
    }
    const refs = args.filter((arg) => !arg.startsWith('-')).slice(1);
    if (refs.some((ref) => ref.startsWith('+'))) {
      return `+refspec による force push は禁止されています。${FORCE_PUSH_HINT}`;
    }
    const targets =
      refs.length > 0 ? refs.map((ref) => ref.slice(ref.lastIndexOf(':') + 1)) : [getBranch()];
    const hit = targets
      .map((target) => target.replace(/^refs\/heads\//, ''))
      .find((target) => PROTECTED_BRANCHES.has(target));
    if (hit) {
      return `${hit} への直接 push は禁止されています。作業ブランチへ push して PR を作ってください。`;
    }
  }
  return null;
}

function positionalArgs(words: string[]): string[] {
  const args: string[] = [];
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index] as string;
    if (VERCEL_OPTIONS_WITH_VALUE.has(word)) index += 1;
    else if (!word.startsWith('-')) args.push(word);
  }
  return args;
}

// 引数なしの `vercel` はデプロイになる。許可したサブコマンド以外はすべて止める
function vercelViolation(command: string): string | null {
  for (const segment of command.split(/&&|\|\|?|;|\n|\(|\)|`|\$\(/)) {
    const words = segment.trim().split(/\s+/);
    const at = words.findIndex((word, index) => {
      const before = words[index - 1];
      return (
        /^(?:.*\/)?(?:vercel|vc)(?:@\S+)?$/.test(word) &&
        (before === undefined || LAUNCHERS.has(before) || ENV_ASSIGNMENT.test(before))
      );
    });
    if (at === -1) continue;
    const [subcommand, action] = positionalArgs(words.slice(at + 1));
    const safe =
      subcommand !== undefined &&
      (VERCEL_SAFE.has(subcommand) ||
        (subcommand === 'env' && action !== undefined && VERCEL_SAFE_ENV.has(action)));
    if (!safe) return VERCEL_REASON;
  }
  return null;
}

// シェルと同じく行継続（\ + 改行）を取り除き、引用符を外す（`"vercel" deploy` や、改行で分けた引数を見逃さない）
function normalize(command: string): string {
  return command.replace(/\\\n/g, '').replace(/["']/g, '');
}

/** フックの入力（JSON 文字列）を受け取り、止める理由を返す。止めないときは null */
export function findViolation(
  input: string,
  getBranch: () => string = currentBranch,
): string | null {
  const command = toolInput(input).command;
  if (typeof command !== 'string') return null;

  const normalized = normalize(command);
  const pushReason = pushViolation(normalized, getBranch);
  if (pushReason) return pushReason;

  const rmReason = rmViolation(normalized);
  if (rmReason) return rmReason;

  const rule = RULES.find(({ pattern }) => pattern.test(normalized));
  return rule ? rule.reason : vercelViolation(normalized);
}

const reason = findViolation(readFileSync(0, 'utf8'));
if (reason) {
  process.stderr.write(`${reason}\n`);
  process.exitCode = 2;
}
