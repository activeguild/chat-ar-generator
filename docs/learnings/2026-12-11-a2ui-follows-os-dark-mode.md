# A2UI の部品は OS のダークモードに合わせて文字を明るくする

## 起きたこと

質問の選択肢（チップ）に hover の背景色を付けた変更（`docs/specs/choice-chip-style.md`）のコードレビューで、OS がダークモードだと hover したチップの文字が読めないと指摘された。Playwright で `colorScheme: 'dark'` にして確かめると、hover の前から質問の見出しも白いカードの上で #eee の文字になり、ほぼ読めなかった（`main` の時点からの不具合）。関連（A2UI のテーマが思った値と違った、2 件目）: `docs/learnings/2026-12-11-a2ui-default-style-measure.md`

## 原因

A2UI は最初に部品を出したときにページ全体のスタイルを差し込み、`:root` に `color-scheme: light dark` を付け、部品の色を `light-dark()` で決める。アプリはダークモードに対応しておらず背景を固定しているため、A2UI の文字と、色を指定していない入力欄（チャットの「メッセージ」）・スクロールバーだけがダークモードに切り替わっていた。質問が出るまでは明るいままなので、会話の途中で入力欄の色が変わる。

## 学び

A2UI のようにページ全体へスタイルを差し込むライブラリは、部品の外の見た目も変える。アプリ側で `:root` の `color-scheme` を明示しておく（`src/app/globals.scss`）。ただし親の `color-scheme` を iframe の中の `prefers-color-scheme` に反映するブラウザ（CSS Color Adjust。Chromium は反映せず OS に従う）があるので、`:root` を固定するときは、OS の配色に従わせたい iframe に `color-scheme: light dark` を付ける（PR のレビューで、プレビューと編集画面の iframe が漏れていると 2 回指摘された）。A2UI の見た目を変えたときの QA では、ライトに加えて `colorScheme: 'dark'` でも見る。

## 昇格先

済: `src/app/globals.scss`, `design.md`
