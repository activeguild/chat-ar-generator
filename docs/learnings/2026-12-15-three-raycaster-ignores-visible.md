# three.js の Raycaster は visible を見ないので、隠した部品もタップに当たる

## 起きたこと

- 2026-12-15 画像トラッキングの QA の計画で、「動画が終わってから出す」リンクのボタンが、まだ出ていない（`visible = false` の）うちに、その位置をタップすると開いてしまう疑いを指摘された。ランタイムは見えない部品を `holder.visible = false` で隠し、タップは `raycaster.intersectObjects(clickable)` の最初の当たりで判定していた

## 原因

- three.js の `Raycaster.intersectObjects` は、物の `visible` も親の `visible` も見ずに当たりを返す（描くときだけ `visible` を見る）。見えないものはタップできない、という前提が成り立たない

## 学び

- 3D の部品のタップは、当たった物から親へたどり、どれかが `visible = false` なら外してから使う（`runtime/image-tracking.js` の `shownInScene`）
- 部品を出したり隠したりする演出を足したら、隠れている間にその位置をタップする確認を QA に入れる

## 昇格先

検討中: ランタイム（単体テストの対象外）にしか現れないので lint にできない。3D のタップを扱うランタイムがもう 1 つ増えたら、`.claude/rules/frontend.md` に足す
