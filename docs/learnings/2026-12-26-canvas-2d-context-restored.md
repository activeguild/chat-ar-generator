# 2D の canvas も中身を捨てられることがあり、描き方の設定まで元に戻る

## 起きたこと

クリアのカードのコードを隠す銀色の面（`docs/specs/find-game-scratch-code.md`）は、一度だけ描いて、大きさが同じなら描き直さない作りだった。PR の後のコードレビューで、別のアプリから戻ったときに面が透明になり、コードが見えているのに「コピー」を押せなくなると指摘された。関連: `2026-12-26-still-canvas-needs-context-restore.md`（3D の canvas で同じ種類）

## 原因

ブラウザは、GPU の描画が打ち切られると 2D の canvas の中身も捨て、作り直した後に `contextrestored` を送る。そのとき `globalCompositeOperation`・`lineWidth`・`setTransform` なども初期値に戻る。WebGL の側だけ `context-lost.js` で備えていて、2D は見ていなかった。

## 学び

毎コマ描き直さない 2D の canvas では、`contextrestored` で、絵と描き方の設定の両方を作り直す。`contextrestored` を送らないブラウザもあるので、canvas の外（「こすらずに見る」のボタン）にも同じことができる道を残す。

## 昇格先

検討中: 2 件目。毎コマ描かない canvas は、合図（`webglcontextrestored`・`contextrestored`）も登録の順も違うので、機械的に見分ける形が定まらない
