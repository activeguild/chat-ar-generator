// `pnpm qa:check [url]`（経過は stderr に出す）: QA（qa-runner）の実行環境を確かめる。playwright を import でき、Chromium を起動でき、
// url を渡したときはそのページに到達できる（HTTP 400 未満）ことを確かめ、1 つでも欠ければ exit 1。
// Chromium が無いときは `pnpm qa:install`（playwright install chromium）。playwright のバージョンは package.json で固定している
type Page = {
  goto(url: string, options: { timeout: number }): Promise<{ status(): number } | null>;
};
type Browser = { version(): string; newPage(): Promise<Page>; close(): Promise<void> };
export type Chromium = { launch(): Promise<Browser> };

const GOTO_TIMEOUT_MS = 15_000;

/** 問題があれば、その説明を返す（空なら環境は整っている）。成功した確認は log に出す */
export async function checkQaEnv(
  load: () => Promise<{ chromium: Chromium }>,
  url: string | undefined,
  log: (message: string) => void,
): Promise<string[]> {
  let chromium: Chromium;
  try {
    ({ chromium } = await load());
  } catch (error) {
    return [`playwright を import できません（pnpm install --frozen-lockfile）: ${String(error)}`];
  }
  log('playwright: import OK');

  let browser: Browser;
  try {
    browser = await chromium.launch();
  } catch (error) {
    return [`Chromium を起動できません（pnpm qa:install）: ${String(error)}`];
  }
  log(`chromium: ${browser.version()}`);

  try {
    if (url === undefined) return [];
    const response = await (await browser.newPage()).goto(url, { timeout: GOTO_TIMEOUT_MS });
    if (response === null) return [`${url} に到達できません（応答がありません）`];
    if (response.status() >= 400) return [`${url} が HTTP ${response.status()} を返しました`];
    log(`${url}: HTTP ${response.status()}`);
    return [];
  } catch (error) {
    return [`${url} に到達できません: ${String(error)}`];
  } finally {
    await browser.close();
  }
}

if (process.argv[1]?.endsWith('check-qa-env.ts')) {
  const problems = await checkQaEnv(() => import('playwright'), process.argv[2], console.error);
  for (const problem of problems) console.error(problem);
  process.exitCode = problems.length > 0 ? 1 : 0;
}
