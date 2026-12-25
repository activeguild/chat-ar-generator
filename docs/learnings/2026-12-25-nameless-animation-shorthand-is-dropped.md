# 名前の無い `animation` の一括指定は、本番ビルドで `none` に縮められる

## 起きたこと

動きの種類ごとに `animation-name` だけを変えようとして、共通の所に `animation: 3s ease-out infinite` と書いた。`pnpm build` の CSS では `animation: none` になり、どの見本も動かなかった。単体テスト（クラスと属性だけを見る）は通っていた。

## 原因

`animation` の一括指定で名前を省くと、名前は `none` になる。Next.js の CSS の圧縮（Lightning CSS）は「名前が none なら何も動かない」とみなして、長さやくり返しも捨てて `none` に縮める。後から `animation-name` を足しても、長さが 0 のまま。

## 学び

共通の長さと、種類ごとの名前を分けて書くときは、`animation-duration`・`animation-timing-function`・`animation-iteration-count` を分けて書く。動きの QA は、`getComputedStyle` の `animationDuration` か `document.getAnimations()` で、本当に動いているかまで見る。

## 昇格先

検討中: 名前の無い `animation` の一括指定は、まだこの 1 か所だけ。もう 1 度出たら、検査スクリプトで検出する
