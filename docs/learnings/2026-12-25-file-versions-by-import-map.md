# 生成ページの JavaScript の版は、ファイルを書き換えずに import map で付けられる

## 起きたこと

- 2026-12-25 同じ場所に上書きした生成ページで、キャッシュに残った古い JavaScript と新しい `index.html` が混ざる問題（2026-12-24-html-attribute-needs-script-to-undo.md・2026-12-24-renamed-export-breaks-cached-page.md）を、まとめて防ぐことにした（activeguild/chat-ar-generator の `docs/specs/ar-page-file-versions.md`）

## 原因

生成ページの JavaScript は、いつも同じ名前で互いを `import` する。URL に版を付けるには、読む側のファイルの中の名前まで変える必要があるように見えていた

## 学び

- import map のキーに `./ambient.js` のような相対の URL を書くと、どのファイルからの `import`（`import()` も）でも、版の付いた URL に向けられる。ランタイムを変換せずに済み、import map を知らないブラウザ（iOS 16.3 以前）は、版の無い URL のまま動く
- `modulepreload` の URL は import map で変わらないので、同じ版を自分で付ける。付けないと 2 回読まれる（Chrome 66〜88 は先読みだけを知っているので、付けると 2 回読む。残っている端末が少ないので許した）
- import map は、最初の `modulepreload` より前に置く。`fetch` や `<script src>` には効かない

## 昇格先

済: `src/lib/ar/fileVersions.ts` と、書き出したフォルダの JavaScript がすべて対応表にあることのテスト
