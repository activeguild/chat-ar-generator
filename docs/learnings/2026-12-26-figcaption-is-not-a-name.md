# figcaption は figure の名前にならない。まとまりの名前は aria-label で付け、ブラウザの読み上げの木で確かめる

## 起きたこと

- 2026-12-26 LP の「ロゴの並び」で、`<figure><figcaption>協賛</figcaption>…` と書けば読み上げに「協賛」のまとまりと伝わると考えていた。QA で Chromium の読み上げの木（CDP の `Accessibility.getFullAXTree`）を見ると、figure の名前は空だった

## 原因

HTML の決まりでは figcaption が figure の名前になるが、Chromium は使わない。Playwright の `ariaSnapshot()` と `getByRole` は、ブラウザの木ではなく自分の計算で名前を出すので、`figure "協賛"` と返り、これで確かめると見逃す

## 学び

- まとまりの名前が要るときは `aria-label`（か `aria-labelledby`）で付ける
- 読み上げの名前を QA で確かめるときは、`ariaSnapshot()` ではなく CDP の `Accessibility.getFullAXTree` を見る

## 昇格先

検討中: 「見比べる写真」（`src/lib/ar360/page.ts` の compare）の説明も同じ書き方。まとまりの名前を付けるかは、その部品を触るときに決める
