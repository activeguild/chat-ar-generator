# AGENTS.md は agentRules: false でも、既定で有効な agentUpgrade が書く（5 件目）

## 起きたこと

- 2026-12-22 QA の計画の確認事項を反映したコミットに、`AGENTS.md`（「Next.js upgrade reminders」のブロックだけ）が入り、修正の差分のコードレビューで重大な指摘になった。コミットから外した（この回の日次改善の PR）。関連する既存の学び: `2026-12-19-dev-server-writes-agents-md.md`・`2026-12-21-agents-md-picked-again.md`・`2026-12-22-agents-md-fourth-time.md`

## 原因

`next.config.ts` の `agentRules: false` が止めるのは、Next.js の規約のブロック（`nextjs-agent-rules`）だけ。Next.js 16.5 の `experimental.agentUpgrade` は既定が `'security'`（`node_modules/next/dist/server/config-shared.js`）で、`next dev` が別のブロック（`nextjs-agent-upgrade`）を `AGENTS.md` に書く。そのため「書き出させない」設定をしていても、開発サーバーを起動するたびに未追跡の `AGENTS.md` ができ、`git add -A` で拾われる。これまでの 4 件は、コミットのしかたの不注意として扱っていた

## 学び

`AGENTS.md` が出るのは設定の抜けで、注意では防げない。`next.config.ts` の `experimental.agentUpgrade: false` で止まる（`router-server.js` と `build/index.js` は、この値が `security` / `latest` / `experimental-future` のときだけ書く）。Next.js を上げたときは、`agent` の付く新しい既定の設定が増えていないかを確かめる

## 昇格先

検討中: `next.config.ts` に `experimental.agentUpgrade: false` を足すか（または `.gitignore` に足すか）を人に決めてもらう（PR の「確認してほしいこと」と activeguild/chat-ar-generator#81 に書く）
