# A2UI の Text は Markdown の描画を画面が渡さないと何も出さない

## 起きたこと

- 2026-12-04 質問カード（`@a2ui/react` の `A2uiSurface` + basic カタログ v1.0）を描いたところ、`Text` 部品が空になり、コンソールに「can't render markdown because no markdown renderer is configured」が出た（PR 作成前）

## 原因

basic カタログの `Text` は Markdown を描く部品で、描画する関数（`MarkdownContext`）か React 部品（`MarkdownComponentContext`）を画面が渡す前提になっている。渡さなければ文字を出さない

## 学び

`A2uiSurface` を置くときは `MarkdownComponentContext.Provider` で描画の部品を必ず渡す。Claude の文をそのまま出すなら、HTML として解釈しない部品（文字列をそのまま描く）にする。jsdom では Lit の部品が Shadow DOM の中に非同期で描かれ、Testing Library から中身を確かめられないので、文字が出ることはブラウザ（Playwright）で確かめる

## 昇格先

済: `src/components/QuestionCard/QuestionCard.tsx`
