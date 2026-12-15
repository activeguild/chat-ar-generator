# 8th Wall のオープンソースのエンジンは、カメラの大きさを渡さないと画像の向きを誤る

## 起きたこと

- 2026-12-15 画像トラッキングのランタイムを Playwright（偽のカメラにかざす画像を映す）で確かめたところ、画像は見つかるのに、重ねた動画が画像から大きくずれて斜めに出た。エンジンが返す `reality.intrinsics` は NaN を含んでいた。参照の React の部品（`activeguild/8thwall-react-three-fiber`）は、この NaN を「エンジンが画角を返さない」とみなし、動画の大きさから画角を見積もっていた
- 同じ確かめで、PC（Chromium）で「始める」を押すと `No valid session manager` で止まった。`XR8.XrController.configure({ disableWorldTracking: true })` を渡していても、PC では「位置の追跡を切ってください」と断られた
- 偽のカメラを横長（960×720）にすると、縦長の画面のスマホとして動かしたときだけ、正面に映した画像を約 56 度回った向きと誤った。縦長（720×960）なら正面になった

## 原因

- エンジンのカメラの内部パラメータは、パイプラインの `onStart`（と `onCanvasSizeChange`）で `XR8.XrController.updateCameraProjectionMatrix({ cam: { pixelRectWidth, pixelRectHeight, nearClipPlane, farClipPlane }, origin, facing })` を呼ばないと決まらない。8th Wall の three.js 用の部品（`XR8.Threejs`）は中でこれを呼ぶが、参照の React の部品は呼んでいない
- 同梱の `xr-tracking.js` の `configure` は `disableWorldTracking` を読まない（ミニファイされた中身に処理が無く、断る文言だけがある）。そのため PC では使えず、スマホでは位置の追跡が動いたままになる（傾きセンサーの許可は、`requestPermission` を `granted` で返して出さずに通す）
- 横長の偽のカメラは、縦長の画面のスマホの実際のカメラ（縦長の映像を返す）と食い違う。試験の映像の向きの問題で、ランタイムの不具合ではなかった

## 学び

- エンジンの API は、参照の React の部品だけを手本にせず、エンジン同梱の three.js 用の処理（`xr.js` の中の `reality.imagefound` の扱いや `updateCameraProjectionMatrix` の呼び出し）を読んで合わせる。画像の中心と縮尺も、同じ処理の計算（認識の範囲の高さが 1、範囲の中心から画像全体の中心へずらす）に合わせた
- 画像トラッキングを Playwright で確かめるときは、スマホとしてエミュレートし（`devices['Pixel 7']`）、縦長の y4m を `--use-file-for-fake-video-capture` に渡し、`getUserMedia` の向き・大きさの指定を外す。PC としては動かない
- 偽のカメラで向きがずれたら、まず試験の映像の縦横を疑う

## 昇格先

検討中: エンジンの使い方の決まりはランタイム（`runtime/image-tracking.js`、単体テストの対象外）にしか現れず、lint にできない。2 件目が出たら、ランタイムの QA の手順（`.claude/agents/qa-runner.md`）に試験の映像の作り方を足す
