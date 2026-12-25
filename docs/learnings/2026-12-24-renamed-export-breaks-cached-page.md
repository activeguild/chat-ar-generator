# 生成ページの JavaScript の export を改名すると、キャッシュの残った端末で AR が始まらない

## 起きたこと

- 2026-12-24 クリアのカードのコードをコピーするため（activeguild/chat-ar-generator の `docs/specs/find-game-clear-code.md`）、`runtime/lp-share.js` の `copyUrl` を、役割が広がったので `copyText` に改名した。コードレビューで、書き出し直した ZIP を同じ場所に上書きすると、ブラウザに残った前の `lp-share.js` と新しい `ar360.js` が組み合わさり、`import` する名前が無くてページ全体が動かなくなると分かった

## 原因

生成ページの JavaScript は複数のファイルに分かれ、URL に版が付いていない。片方だけ新しくなると、足りない名前の `import` は、使う所だけでなくモジュール全体の読み込みに失敗する（2026-12-24-html-attribute-needs-script-to-undo.md と同じ原因）
- 2026-12-25 にも、画像トラッキングのハート・星（`docs/specs/tap-hearts-stars.md`）で `runtime/ambient.js` に export を足し、`image-tracking.js` から名前で読んで同じ指摘を受けた。ファイルに版を付けた後（`docs/specs/ar-page-file-versions.md`）も、import map の効かない古い Safari（iOS 16.3 以前）では起きる
- 2026-12-25 編集画面の写真の見本（`docs/specs/editor-photo-sample.md`）で、`ar360.js` の中の関数を `photo-frame.js` に移して、また同じ指摘を受けた。新しいファイル（`photo-paper.js`）に置いて直した

## 学び

- `runtime/` のファイルの間で使う export は、改名・削除しない。役割が広がったら、読み込む側で `import { copyUrl as copyText }` のように名前を付ける
- 既存のファイルに新しい export を足して、別のファイルから読むのも同じ食い違いになる。使う所のファイルの中に書けるなら、そこに書く。長くて写したくなければ、`import * as` で読み、無いときはその飾りだけを省いて動かす（足りない名前があっても読み込みは失敗しない）
- 関数をほかのファイルへ移すときは、既存のファイルに足さず、新しい名前のファイルに置く（前の端末に残っていないので、食い違わない）。写すファイルの一覧（`publish.ts`・`page.ts`・`src/app/editor/[file]/route.ts`）にも足す

## 昇格先

検討中: 同じ原因の 2 件目。生成ページの JavaScript の URL に版を付ける（書き出しのときに `?v=` を付けるか、ファイル名に付ける）と、まとめて防げる。別の PR で検討する
