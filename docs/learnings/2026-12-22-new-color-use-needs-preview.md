# 色を新しい描き方に使うときは、打っている途中の色を見せる値（previewConfig）で外す

## 起きたこと

- 2026-12-22 光らせる設定（activeguild/chat-ar-generator の日次改善。`docs/specs/ar360-object-glow.md`）のコードレビューで、3D の編集画面で光らせた物の色を打っている途中（`#FF`）に、光の輪のグラデーション（`CanvasGradient.addColorStop`）が `rgba(255,NaN,NaN,0.6)` を読めずに例外を投げ、3D ビューが組み直しの途中で止まると指摘された（`important`）。同じ指摘の 3 件目の系統: `2026-12-10-freeze-only-the-invalid-part.md`・`2026-12-10-preview-value-on-every-path.md`

## 原因

オブジェクトの色は、これまで three.js の `Color`（読めない色は警告だけで続ける）にしか渡しておらず、`previewConfig` は周囲の演出と雲の色だけを外していた。新しく Canvas 2D のグラデーションに色を渡したが、こちらは読めない色で例外を投げる。

## 学び

設定の色を、three.js の `Color` 以外（Canvas 2D・CSS の文字列など）に新しく渡すときは、編集画面では打っている途中の値が届くと考え、`src/lib/ar360/editing.ts` の `previewConfig` に、その色を使う表示だけを外す処理を足す（設定全体を止めない）。ランタイムの側で個別に守ると、見せる値の判定が経路ごとに分かれる。

## 昇格先

済: `.claude/rules/frontend.md`
