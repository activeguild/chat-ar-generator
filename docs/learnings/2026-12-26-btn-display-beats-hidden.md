# ボタンに hidden を付けても、`.btn` の display に負けて消えない

## 起きたこと

画像トラッキングの「こすらずに見る」（`docs/specs/part-scratch.md`）は、面が消えると `button.hidden = true` で隠す。単体テストは `hidden` が付くことを見て通ったが、ブラウザで試すと、すべての面が消えた後もボタンが画面に残った。

## 原因

`runtime/ar360.css` の `.btn { display: inline-flex }` が、ブラウザの既定の `[hidden] { display: none }` より強い。前に足した `#doneReveal` には、その ID だけの打ち消しが書いてあり、次のボタンには効かなかった。jsdom には CSS が入らないので、単体テストでは分からない。

## 学び

`display` を持つ共通のクラスには、同じ場所に `[hidden]` の打ち消しも置く（部品ごとに書かない）。`hidden` で出し入れする部品を足したら、ブラウザで「消えた後」の画面まで見る。ここでは `.btn[hidden]` にまとめ、ボタンごとの打ち消しを要らなくした。

## 昇格先

済: `runtime/ar360.css`
