# 8th Wall のエンジン（同梱）

画像トラッキングの生成ページに写す、8th Wall のオープンソースのエンジンのうち、使う 2 ファイルと、そのライセンス表記だけを置いている。

| ファイル | 内容 |
| --- | --- |
| `xr.js` | エンジンの本体 |
| `xr-tracking.js` | 画像トラッキングの処理（`data-preload-chunks="slam"` で読む） |
| `8thwall-licenses.txt` | エンジン（Niantic Spatial・MIT）・取得元（MIT）・エンジンの中のライブラリのライセンス文と、ソースの場所。生成ページを書き出すときに `xr.js` と一緒に写す |

- 取得元: `activeguild/8thwall-react-three-fiber` のコミット `c45c8a9e7abe1defd1dc242e2e7c0ed0d8c5d9e3` の `8thwall/`（元は [8th Wall のエンジン](https://github.com/8thwall/8thwall/tree/main/packages/engine)）
- 依存として入れず同梱している理由: 取得元が非公開のリポジトリで、CI から取得できないため
- 第三者の圧縮済みのファイルなので、Biome の対象から外している（`biome.json`）。Semgrep は既定で `vendor/` を見ない
- 更新するときは、`xr.js`・`xr-tracking.js` を取得元の同じ名前のファイルで差し替え、上のコミットを書き換える（この 2 つは手で編集しない）
- `8thwall-licenses.txt` は取得元に無く、このリポジトリで作ったもの。エンジンを更新したら、中のライブラリが変わっていないか（8th Wall のリポジトリの `reality/app/xr/js/package-lock.json`）を確かめて合わせ、ソースの場所のコミットも書き換える。生成ページの URL から開けるよう、名前は小文字にする（`src/lib/server/arFiles.ts` の名前の形）。特に ua-parser-js は 2.0.0-beta.1 から AGPL-3.0 に変わったので、フォークの版が上がっていたら配ってよいかを先に確かめる
