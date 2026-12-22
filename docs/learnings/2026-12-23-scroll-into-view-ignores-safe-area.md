# scrollIntoView は、スクロールする要素の余白（ホームバーの分）を避けない

## 起きたこと

- 2026-12-23 LP の共有ボタンの案内を、画面の外に出たら `scrollIntoView({ block: 'nearest' })` で見える所まで動かした。コードレビューで、iPhone ではホームバーの帯に重なると指摘された（activeguild/chat-ar-generator#107）

## 原因

生成ページは `viewport-fit=cover` で画面の端まで使い、ホームバーの分は `#start` の `padding`（`env(safe-area-inset-bottom)`）で空けている。`block: 'nearest'` は要素の端をスクロールする枠の端にちょうど合わせるだけで、枠の `padding` は計算に入らない。

## 学び

生成ページの中で `scrollIntoView` を使うときは、動かす要素に `scroll-margin`（または枠に `scroll-padding`）で、ホームバーの分と余白を足す。PC の画面では `env()` が 0 なので、見た目の確認では気づけない。

## 昇格先

検討中: まだ 1 件目。生成ページで scrollIntoView を使う所はほかに無い
