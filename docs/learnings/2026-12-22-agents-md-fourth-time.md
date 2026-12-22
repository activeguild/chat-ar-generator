# 開発サーバーが書いた AGENTS.md を、QA の後のコミットでまた拾った（4 件目）

## 起きたこと

- 2026-12-22 QA のために `pnpm dev` を起動した後、QA の NG の修正を `git add -A` でコミットし、開発サーバーが書いた `AGENTS.md` まで入れてしまった。修正の差分のコードレビューで重大な指摘になり、コミットから外した（activeguild/chat-ar-generator#82）。関連する既存の学び: `2026-12-19-dev-server-writes-agents-md.md`・`2026-12-21-agents-md-picked-again.md`

## 原因

開発サーバーは起動のたびに `AGENTS.md` を書き、`.gitignore` に入っていないので未追跡のファイルとして残る。QA の途中のコミットは急ぎがちで、`git status --short` を見ずに `git add -A` した

## 学び

文書の注意では 4 回目も防げなかった。開発サーバーを起動した後のコミットは、ファイルを名前で足す（`git add <パス>`）か、`git status --short` の未追跡のファイルを必ず見る。仕組みで防ぐには `AGENTS.md` を `.gitignore` に足すのが確実

## 昇格先

検討中: 4 件目。`.gitignore` に足すかは人に決めてもらう（PR の「確認してほしいこと」に書く）
