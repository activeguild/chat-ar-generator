# A2UI の部品は OS のダークモードに合わせて文字を明るくする

## 起きたこと

質問の選択肢（チップ）に hover の背景色を付けた変更（`docs/specs/choice-chip-style.md`）のコードレビューで、OS がダークモードだと hover したチップの文字が読めないと指摘された。Playwright で `colorScheme: 'dark'` にして確かめると、hover の前から質問の見出しも白いカードの上で #eee の文字になり、ほぼ読めなかった（`main` の時点からの不具合）。関連: `docs/learnings/2026-12-11-a2ui-default-style-measure.md`

## 原因

A2UI が差し込む既定のスタイルは `:root` に `color-scheme: light dark` を付け、部品の色を `light-dark()` で決める。アプリはダークモードに対応しておらず、質問カードの背景を常に白にしているため、文字の色だけがダークモードに切り替わっていた。

## 学び

A2UI の部品を置く入れ物に固定の背景色を付けるときは、入れ物に `color-scheme` も付けて A2UI の配色をそろえる。A2UI の見た目を変えたときの QA では、ライトに加えて `colorScheme: 'dark'` でも見る。

## 昇格先

検討中: 1 件目。A2UI の部品を置く場所が増えたら、`design.md` の「1 ビジュアルテーマ」にダークモードの扱いを書く
