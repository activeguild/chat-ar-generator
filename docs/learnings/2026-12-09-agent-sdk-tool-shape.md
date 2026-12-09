# Agent SDK の tool() に渡す shape は、Claude に見せる定義と、ハンドラの前の検証の両方に使われる

## 起きたこと

- 2026-12-09 Claude Code の経路で、ask_user / set_ar_config の文字数の上限・範囲・型の誤りが、API の経路と違う英語の文言（`MCP error -32602: Input validation error: ... String must contain at most 200 character(s)`）で Claude に返り、R6 の検証エラーの回数（4 回まで直させる）にも入っていなかった
- テストの偽の SDK は shape で弾かれる入力もハンドラに渡していたので、見逃していた
- 関連: `2026-12-09-claude-tool-input-mojibake.md`（同じ「SDK がハンドラの前に shape で検証する」ことによる不具合の 2 件目）

## 原因

Agent SDK の MCP サーバーは、`tool()` に渡した zod の shape で (1) Claude に見せる引数の定義（tools/list の inputSchema。zod-to-json-schema で作る）を作り、(2) ハンドラを呼ぶ前に引数を検証する。検証で落ちると、ハンドラを呼ばずに英語の zod のエラーを isError で返す。tools/list には `TOOLS` の項目ごとの説明は入らず、zod の上限・enum・必須だけが入る。

## 学び

- 検証をハンドラに寄せたいときは、shape の各項目を `schema.catch(({ input }) => input)` で包むと、SDK の検証は何も弾かない。ただし `.catch` は undefined も通すため、zod-to-json-schema が必須の項目を任意と判定し、tools/list の `required` が消える。`isOptional` を元の schema の値に合わせると、tools/list は元の shape と 1 文字も変わらない（実際の SDK で確かめた）
- 最上位の未知の項目は、SDK が `z.object(shape)` で取り除いてからハンドラに渡すので、ハンドラでは気づけない
- SDK を偽物にするテストは、ツールと MCP サーバーは本物の SDK を使い、MCP の公開 API（`instance.connect` に自前の transport）で tools/list・tools/call を送る。検証の順序や定義の中身を偽物が勝手に決めないようにする

## 昇格先

済: `src/lib/chat/sdkShape.ts`、`test/sdkMcpClient.ts`
