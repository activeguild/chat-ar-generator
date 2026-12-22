# QA で開発サーバーを動かした後の `git add -A` は、AGENTS.md を拾う（2026-12-22 に 3 度目）

## 起きたこと

- 2026-12-22 日次改善の作業で、QA（qa-runner が `pnpm dev` を使う）の後に `git add -A` でコミットし、開発サーバーが書いた `AGENTS.md` がコミットに入った。修正の差分のレビューで重大な指摘として見つかり、外した（activeguild/chat-ar-generator の日次改善の PR）

## 原因

`2026-12-22-agents-md-from-agent-upgrade.md` のとおり、開発サーバーは `experimental.agentUpgrade` の既定で `AGENTS.md` を書く。設定は人が決めるまで変えていないので、注意（ファイルを名前で足す）だけが頼りで、`git add -A` を使うと防げない

## 学び

開発サーバーを一度でも動かした後は、`git add -A` を使わず、変えたファイルを名前で足す（`git status --short` を見てから）。コミットの前に `git diff --cached --stat` に `AGENTS.md` が無いことを確かめる

## 昇格先

検討中: `2026-12-22-agents-md-from-agent-upgrade.md` と同じく、`next.config.ts` の `experimental.agentUpgrade: false` か `.gitignore` かを人に決めてもらう（PR の「確認してほしいこと」と activeguild/chat-ar-generator#81 に書く）
