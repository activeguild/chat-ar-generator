# 8th Wall のエンジン（同梱）

画像トラッキングの生成ページに写す、8th Wall のオープンソースのエンジンのうち、使う 2 ファイルだけを置いている。

| ファイル | 内容 |
| --- | --- |
| `xr.js` | エンジンの本体 |
| `xr-tracking.js` | 画像トラッキングの処理（`data-preload-chunks="slam"` で読む） |
| `8thwall-LICENSES.txt` | エンジン（Niantic Spatial・MIT）・取得元（MIT）・エンジンの中のライブラリのライセンス文と、ソースの場所。生成ページを書き出すときに `xr.js` と一緒に写す |

- 取得元: `activeguild/8thwall-react-three-fiber` のコミット `c45c8a9e7abe1defd1dc242e2e7c0ed0d8c5d9e3` の `8thwall/`（元は [8th Wall のエンジン](https://github.com/8thwall/8thwall/tree/main/packages/engine)）
- 依存として入れず同梱している理由: 取得元が非公開のリポジトリで、CI から取得できないため
- 第三者の圧縮済みのファイルなので、Biome の対象から外している（`biome.json`）。Semgrep は既定で `vendor/` を見ない
- 更新するときは、取得元の同じ名前のファイルで差し替え、上のコミットを書き換える。手で編集しない。中のライブラリが変わっていないか（8th Wall のリポジトリの `reality/app/xr/js/package-lock.json`）を確かめ、`8thwall-LICENSES.txt` も合わせる
