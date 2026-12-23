# ページの時計を差し替えた QA では、Playwright の `click` が終わらない

## 起きたこと

- 2026-12-23 登場の動きを 0.05 秒ずつ進めて見るために `requestAnimationFrame` を差し替えたら、体験中のボタンへの `page.click` が、見えて押せるのに 5 秒で時間切れになった（activeguild/chat-ar-generator#114）

## 原因

`page.click` は、要素が動いていないことを `requestAnimationFrame` の 2 コマで確かめてから押す。差し替えた後は、こちらが進めるまでコマが来ないので、確かめが終わらない。

## 学び

動きを正確な時刻で見るときは `performance.now` と `requestAnimationFrame` を差し替えて進めるのが確実（ソフトウェア描画でも時刻がずれない）。その間のボタンは、`getBoundingClientRect` で位置を取って `page.mouse.click(x, y)` で押す。

## 昇格先

不要: QA の手順の知識で、静的チェックにできない
