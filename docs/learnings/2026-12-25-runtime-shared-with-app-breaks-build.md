# アプリも読む `runtime/` のファイルから、書き出し時に作るファイルを `import()` するとビルドだけが落ちる

## 起きたこと

- 2026-12-25 撮影ボタンの写真に QR コードを入れるため（activeguild/chat-ar-generator の `docs/specs/photo-qr.md`）、`runtime/photo-qr.js` に、大きさを決めて描く関数と、`qrcode.js` を `import()` してマスを作る関数を一緒に置いた。lint・型・テスト（カバレッジ 100%）は通ったのに、`pnpm build` が `Can't resolve './qrcode.js'` で失敗した

## 原因

`photo-qr.js` は `photo-paper.js` から読まれ、`photo-paper.js` は編集画面の見本（`src/lib/ar360/photoSample.ts`）からも読まれる。`qrcode.js` は書き出すときに生成ページのフォルダへ作るもので、リポジトリには無い。名前を変数で渡すとテストの Vite は見逃すが、Turbopack は変数の中の値まで追って解決しようとする

## 学び

- `runtime/` のファイルには、生成ページだけが読むものと、アプリ（`src/`）も読むものがある。アプリも読むファイル（`photo-paper.js`・`photo-frame.js`・`photo-qr.js` など）と、そこから読まれるファイルには、生成ページにしか無いファイルの `import()` を置かない。読み込む関数は別のファイル（`photo-qr-load.js`）に分ける
- テストが通ってもこの失敗は見つからない。`runtime/` の `import` を変えたら `pnpm build` まで流す

## 昇格先

不要: `pnpm build` が検証と CI で必ず検出する
