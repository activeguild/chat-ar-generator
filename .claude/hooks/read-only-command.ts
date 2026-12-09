// Bash のコマンドが読み取りだけかを判定する（docs/specs/protected-config-bash-confirmation.md の R6）。
// 許可リストのコマンドを ;・&&・||・|・改行でつないだものだけを読み取りとみなし、確かめられない形
// （$ の展開・バッククォート・括弧・ブレース・ファイルへのリダイレクト・バックグラウンド）は読み取りでないとする。
// 誤って読み取りとみなすと保護対象への書き込みを確認なしで通すので、迷う形は読み取りでない側に倒す。
// 文字列の検査なので、引用符の外の glob の展開結果がオプションになる場合などは見落とす（仕様書の「やらないこと」）

type Check = (args: string[]) => boolean;

const PLAIN: Check = () => true;

// 長いオプションは、一意に決まる先頭部分（`--out` で `--output`）も受け付けるコマンドがある。
// 禁止のオプションはどれも `--` で始まるので、3 文字以上の先頭部分は必ず `--` で始まる
function noLongOption(forbidden: string[]): Check {
  return (args) =>
    args.every((arg) => {
      const name = arg.split('=')[0] as string;
      return !(name.length >= 3 && forbidden.some((f) => f.startsWith(name)));
    });
}

// 短いオプションはまとめて書ける（`sort -uo x`・`git grep -nO vi`）
function noShortOption(letter: string): Check {
  return (args) => args.every((arg) => !(/^-[^-]/.test(arg) && arg.includes(letter)));
}

function all(...checks: Check[]): Check {
  return (args) => checks.every((check) => check(args));
}

const FIND_ACTIONS = new Set([
  '-delete',
  '-exec',
  '-execdir',
  '-ok',
  '-okdir',
  '-fprint',
  '-fprint0',
  '-fprintf',
  '-fls',
]);

// 式の中の w・e で書き込み・実行ができるので、行の範囲を表示する形だけ許す。
// 式の後ろのオプション（`-i`）も GNU sed は受け付ける
const SED_PRINT = /^(\d+|\$)(,(\d+|\$))?p$/;

const GIT_READ = new Set([
  'show',
  'log',
  'diff',
  'grep',
  'status',
  'ls-files',
  'rev-parse',
  'blame',
  'cat-file',
]);
const gitOutput = noLongOption(['--output']);
const gitGrepPager = all(noShortOption('O'), noLongOption(['--open-files-in-pager']));

const versionOnly =
  (...allowed: string[]): Check =>
  (args) =>
    args.length === 1 && allowed.includes(args[0] as string);

// git とサブコマンドの間は --no-pager だけ（`-c core.pager=…` で任意のコマンドを動かせる）
function gitReadOnly(args: string[]): boolean {
  const rest = args[0] === '--no-pager' ? args.slice(1) : args;
  const [sub, ...options] = rest;
  if (sub === '--version') return options.length === 0;
  if (sub === undefined || !GIT_READ.has(sub)) return false;
  return gitOutput(options) && (sub !== 'grep' || gitGrepPager(options));
}

const COMMANDS = new Map<string, Check>([
  ['cat', PLAIN],
  ['head', PLAIN],
  ['tail', PLAIN],
  ['wc', PLAIN],
  ['ls', PLAIN],
  ['pwd', PLAIN],
  ['echo', PLAIN],
  ['which', PLAIN],
  ['grep', PLAIN],
  ['diff', PLAIN],
  // --pre と --hostname-bin は、指定した実行ファイルを起動する
  ['rg', noLongOption(['--pre', '--hostname-bin'])],
  ['find', (args) => args.every((arg) => !FIND_ACTIONS.has(arg))],
  // -o は出力先、-T は一時ファイルの置き場所に書く。--compress-program は指定したコマンドを起動する
  [
    'sort',
    all(
      noShortOption('o'),
      noShortOption('T'),
      noLongOption(['--output', '--compress-program', '--temporary-directory']),
    ),
  ],
  [
    'sed',
    ([flag, script, ...files]) =>
      flag === '-n' && SED_PRINT.test(script as string) && files.every((f) => !f.startsWith('-')),
  ],
  ['git', gitReadOnly],
  ['node', versionOnly('--version', '-v')],
  ['pnpm', versionOnly('--version')],
]);

// シェルの語として読めない・読み取りと確かめられない文字（引用符の外）
const UNSAFE = new Set(['$', '`', '(', ')', '{', '}', '<']);
const BLANK = new Set([' ', '\t']);
// 二重引用符の中で、\ が取り除かれる文字（それ以外の前の \ はそのまま残る）
const DOUBLE_QUOTE_ESCAPABLE = new Set(['$', '`', '"', '\\', '\n']);
// リダイレクトの行き先。シェルのメタ文字の手前までが 1 語（`/dev/null'x'` は `/dev/nullx` という名前）。
// 語を区切る空白は空白・タブ・改行だけ（JS の \s は NBSP・\f なども含むが、bash ではそれらは名前の一部）
const TARGET = /[^ \t\n;&|<>()]*/y;
const DIGITS = /^\d+$/;

/** コマンドを、語に分けたコマンドの並びにする。読み取りと確かめられない形なら null */
function split(command: string): string[][] | null {
  const commands: string[][] = [];
  let words: string[] = [];
  let word = '';
  let inWord = false;
  let quoted = false;
  // まだコマンドが要るか。空の入力と、|・&&・|| の後ろ（末尾に置くとシェルの構文エラー）
  let pending = true;

  const endWord = (keep = true) => {
    if (inWord && keep) words.push(word);
    word = '';
    inWord = false;
    quoted = false;
  };
  // ;・|・&& の前は空にできない（`;;`・先頭の `|` はシェルの構文エラー）
  const endCommand = (allowEmpty: boolean): boolean => {
    endWord();
    if (words.length === 0) return allowEmpty;
    commands.push(words);
    words = [];
    pending = false;
    return true;
  };
  let i = 0;
  while (i < command.length) {
    const c = command[i] as string;
    if (c === "'") {
      const end = command.indexOf("'", i + 1);
      if (end === -1) return null;
      word += command.slice(i + 1, end);
      inWord = true;
      quoted = true;
      i = end + 1;
    } else if (c === '"') {
      i++;
      for (;;) {
        const d = command[i];
        if (d === undefined || d === '$' || d === '`') return null;
        if (d === '"') break;
        const next = command[i + 1] as string;
        if (d === '\\' && DOUBLE_QUOTE_ESCAPABLE.has(next)) {
          if (next !== '\n') word += next;
          i += 2;
        } else {
          word += d;
          i++;
        }
      }
      inWord = true;
      quoted = true;
      i++;
    } else if (c === '\\') {
      const next = command[i + 1];
      if (next === undefined) return null;
      if (next !== '\n') {
        word += next;
        inWord = true;
        quoted = true;
      }
      i += 2;
    } else if (BLANK.has(c)) {
      endWord();
      i++;
    } else if (c === '\n' || c === ';') {
      if (!endCommand(c === '\n')) return null;
      i++;
    } else if (c === '|' || c === '&') {
      const doubled = command[i + 1] === c;
      if (c === '&' && !doubled) return null;
      if (!endCommand(false)) return null;
      pending = true;
      i += doubled ? 2 : 1;
    } else if (c === '>') {
      // `2>&1` の 2 は語ではなく、リダイレクトする fd
      endWord(quoted || !DIGITS.test(word));
      i++;
      // `>&` の後ろが数字だけなら fd の付け替え。それ以外（`>&1foo`）は、その名前のファイルへ書き込む
      const dup = command[i] === '&';
      if (dup || command[i] === '>') i++;
      while (BLANK.has(command[i] as string)) i++;
      TARGET.lastIndex = i;
      const target = (TARGET.exec(command) as RegExpExecArray)[0];
      if (dup ? !DIGITS.test(target) : target !== '/dev/null') return null;
      i += target.length;
    } else if (UNSAFE.has(c) || (c === '#' && !inWord)) {
      return null;
    } else {
      word += c;
      inWord = true;
      i++;
    }
  }
  if (!endCommand(true) || pending) return null;
  return commands;
}

/** コマンド全体が、保護対象を読むだけで書き込まないと言えるか */
export function isReadOnlyCommand(command: string): boolean {
  const commands = split(command);
  return (
    commands !== null &&
    commands.every(([name, ...args]) => COMMANDS.get(name as string)?.(args) === true)
  );
}
