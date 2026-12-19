# 開発サーバーが書いた AGENTS.md を git add -A でコミットした

## 起きたこと

- 2026-12-19 QA のために `pnpm dev` を起動した後、`git add -A` でコミットしたら、Next.js の CLI が書き出した `AGENTS.md`（`nextjs-agent-upgrade` の案内）が入り、修正の差分のコードレビューで指摘された。`next.config.ts` の `agentRules: false` は「AGENTS.md を書き出させない」ための設定だが、この案内は `experimental.agentUpgrade` の流れで別に書かれていた。関連: `2026-12-10-git-add-all-picks-qa-output.md`（QA の出力を `git add -A` で入れた 1 件目）

## 原因

`git add -A` は作業ツリーの知らないファイルまで足す。開発サーバーやサブエージェントが、作業の途中でリポジトリ直下にファイルを書くことがある。

## 学び

開発サーバーを起動した後・サブエージェントの作業の後は、`git add -A` を使わず、変えたファイルを名前で足す。足す前に `git status --short` で知らないファイルが無いかを見る。`agentRules: false` だけでは `AGENTS.md` が書かれることがある。

## 昇格先

検討中: 2 件目。`AGENTS.md` を `.gitignore` に足すか、Next.js の設定で止めるかは、ハーネスの設定の変更になるので人に決めてもらう（PR の「確認してほしいこと」に書いた）
