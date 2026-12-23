# AGENTS.md の混入は、作業環境の `.git/info/exclude` に書けば設定を変えずに防げる

## 起きたこと

- 2026-12-23 開発サーバーで動きを確かめた後の `git add -A` で、また `AGENTS.md` がコミットに入り、コードレビューの重大な指摘になった（activeguild/chat-ar-generator の「全部見つけたら景色を変える」の PR）。関連: `2026-12-22-agents-md-git-add-all.md`・`2026-12-22-agents-md-from-agent-upgrade.md`
- 2026-12-23 この学びがあったのに、サーバーを動かす前に流さず、また同じ混入が起きた（activeguild/chat-ar-generator の LP の開催概要の PR。push の前にレビューで見つけて外した）

## 原因

「ファイルを名前で足す」という注意だけに頼っていた。リポジトリの設定（`next.config.ts`・`.gitignore`）の変更は人の判断待ちで、クローンし直すたびに同じ状態から始まる

## 学び

開発サーバーを動かす前に `echo AGENTS.md >> .git/info/exclude` を 1 回流す。リポジトリには何も入らず、その作業環境の `git add -A` だけが拾わなくなる

## 昇格先

検討中: 根本の直し方（`experimental.agentUpgrade: false` か `.gitignore`）は、これまでの学びと同じく人が決める
