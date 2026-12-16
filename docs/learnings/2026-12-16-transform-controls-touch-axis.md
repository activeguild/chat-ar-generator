# TransformControls の axis は、タッチ・ペンでは pointerdown の時点でまだ決まっていない

## 起きたこと

- 2026-12-16 画像トラッキングの 3D の編集で、ギズモを掴んだかを `gizmo.axis !== null` で見てから部品の選択・回り込みを始めていた。マウスでは動いたが、タッチ（CDP の touch イベント）で矢印を押すと、下にある「画像にぴったり重ねる動画」が選ばれてギズモが外れ、矢印の外ではギズモと回り込みが同時に動いた。コードレビューで指摘され、ブラウザで再現した

## 原因

TransformControls は、マウスでは pointermove のホバーで `axis` を決めるが、タッチ・ペンにはホバーが無く、自分の pointerdown の中で `pointerHover` を呼んで初めて決める。編集の操作のリスナーは TransformControls より先に登録されているので、タッチではいつも `axis === null` を見ていた

## 学び

TransformControls と自前のポインター操作を並べるときは、`pointerType !== 'mouse'` のときに自分で `gizmo.pointerHover({ x, y, button })`（NDC の座標）を呼んでから `axis` を見る。360 度の編集画面（`scene-editor.js`）は `dragging-changed` で OrbitControls を止めるだけなので、選択の当たり判定には同じ穴があり得る。マウスで動いた操作も、タッチのイベントで一度確かめる

## 昇格先

検討中: 1 件目。3D ビューの操作をタッチで確かめる手順を QA の観点に入れられないかを、2 件目で考える
