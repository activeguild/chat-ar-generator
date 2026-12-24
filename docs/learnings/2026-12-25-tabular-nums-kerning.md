# tabular-nums だけでは、数字の並びの幅がそろわないことがある

## 起きたこと

- 2026-12-25 LP のカウントダウン（`lp-countdown.md`）の QA で、秒が「11」のときだけ数字が約 0.8px 横にずれた。`font-variant-numeric: tabular-nums` は指定済みだった

## 原因

- `tabular-nums` は 1 文字ずつの幅をそろえるだけで、文字の組ごとの詰め（カーニング）は残る。「1」と「1」の間を詰める書体（この環境では Liberation Sans / Serif）では、「11」だけ狭くなる

## 学び

- 動く数字の幅をそろえるときは、`tabular-nums` と `font-kerning: none` をセットで書く。確かめるときは 00〜59 の幅を全部測る（一部だけだと「11」を見落とす）

## 昇格先

検討中: 動く数字を中央に置く所はまだ少ない。2 件目が出たら `.claude/rules/frontend.md` の「スタイリング」に足す
