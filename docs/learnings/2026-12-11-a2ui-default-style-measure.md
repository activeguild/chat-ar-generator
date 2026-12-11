# A2UI の部品の今の見た目は、ソースの既定値ではなく画面で測る

## 起きたこと

質問カードの選択肢（チップ）の間隔と hover を変える依頼（`docs/specs/choice-chip-style.md`）で、今の値を `@a2ui/web_core` の `ChoicePicker.js` の CSS から読んで「間隔 4px・内側の余白 上下 8px・左右 12px・背景 白」とユーザーに伝えた。Playwright で測ると、間隔 2px・内側 上下 4px・左右 8px・背景 薄い灰だった。hover の背景に選んだ `$color-gray-100` は元の背景とほぼ同じ明るさで、見た目の変化は枠線だけになった。

## 原因

A2UI の部品の CSS は `var(--a2ui-choicepicker-gap, var(--a2ui-spacing-xs, 0.25rem))` のように、部品の変数 → テーマの変数 → 既定値の順に読む。テーマ側（`--a2ui-spacing-xs` や `--a2ui-color-surface`）に値が入っていて、ソースに書かれた最後の既定値は使われていなかった。

## 学び

A2UI の部品の今の見た目（余白・色）を人に伝えたり、変更の案を出したりする前に、開発サーバーで `getComputedStyle` と `getBoundingClientRect` で測る。ソースの `var()` の最後の値は、テーマの変数が無いときの値でしかない。

## 昇格先

検討中: 1 件目。A2UI の見た目を変える依頼が続いたら、`design.md` に A2UI のテーマの実際の値を書き出すことを検討する
