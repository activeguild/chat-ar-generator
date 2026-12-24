# 3D を使えない端末では、ランタイムの途中で作った物を使う前に「始められない理由」が出る

## 起きたこと

- 2026-12-24 画像トラッキングのかざす案内を部品（`runtime/aim-guide.js`）に切り出し、`startImageTracking` の真ん中の「見つけた・見失った」の所で作った。3D を使えない端末では、その行に届く前に `showError` が呼ばれ、`Cannot access 'aim' before initialization` で理由が出なくなった。`startTrouble.test.ts` が落ちて気づいた

## 原因

WebGL を準備できないとき、`startImageTracking` は途中で `showError` を呼んで戻る。`showError` は関数の宣言なのでどこからでも呼べるが、中で使う `const` は、作る行を通るまで使えない

## 学び

`showError` のような、いつ呼ばれてもおかしくない処理が使う物は、ランタイムの関数の先頭（`note` を取る所）で作る

## 昇格先

不要: `startTrouble.test.ts` が、3D を使えない端末での表示をページごと確かめていて、作る順を誤ると落ちる
