# 見せる用の値を 1 つの経路だけで使うと、もう 1 つの経路でほかの編集が止まる

## 起きたこと

2026-12-10 のコードレビュー（activeguild/chat-ar-generator#32）で、`2026-12-10-freeze-only-the-invalid-part.md` を直した後にも `important` の指摘を受けた。体験の視点には `previewConfig` を使ったが、3D ビュー（グリッド）へ送る状態は元の設定から作っており、`runtime/scene-editor.js` が「色が 1 つでも正しくなければ周囲の演出を作り直さない」と演出全体を止めていた。そのため色を打っている途中は、量などの変更が 3D ビューに映らなかった。関連: `2026-12-10-freeze-only-the-invalid-part.md`

## 原因

同じ「入力途中の値を見せない」判定を、表示の経路ごとに別々に書いていた（React 側は外す、runtime 側は止める）。直すときに 1 つの経路しか見なかった。

## 学び

見せる用の値は 1 か所（`previewConfig`）で作り、表示するすべての経路（体験の視点の srcdoc・グリッドへ送る状態）がそれを使う。受け取る側（runtime）では同じ判定を重ねない。

## 昇格先

済: `.claude/rules/frontend.md`
