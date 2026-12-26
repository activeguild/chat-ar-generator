# Claude Agent SDK の道具は、形の合わない入力を自分の処理に渡さず英語の誤りで断る

## 起きたこと

- 色で描く背景（`type: "procedural"`）をやめ、`parseAr360Config` が日本語で「いまの背景を使って」と返すようにした。Anthropic API の経路では届くが、Claude Code の経路では届いていなかった（コードレビューで見つかった。`docs/specs/scene-background.md` の R4）
- 実物の `createSdkMcpServer` で `tools/call` を呼ぶと、処理は呼ばれず `Input validation error` だけが返った
- 2026-12-26 書いた文から作りきる返答で、書き出しに失敗したまま文で終わったら失敗にする判定を、ツールの処理の中の印（`configFailed`）だけで見ていた。形の合わない書き出しは処理に届かないので、AR が無いまま成功で終わった。テストは偽の SDK が検証をしないため通っていた（コードレビューの指摘。activeguild/chat-ar-generator#294）

## 原因

`sdk.tool` に渡した Zod の形で、SDK が先に入力を検証する。テストの偽の SDK は検証をしないので、違いに気づけなかった。

## 学び

片方の経路だけに効く検証がある。Claude に決まった文で直し方を返したい入力は、道具の形では受け取り、自分の処理で断る。テストは、道具の形（`z.object(tool.shape).safeParse`）を通ることも確かめる。

## 昇格先

検討中: 2 件目が出たので、偽の SDK に入力の検証を入れる（いまの多くのテストが、形の合わない入力をツールの処理に渡しているので、別の PR で直す）
