# iframe の中を指でなぞっても、外のページの blur は起きない

## 起きたこと

チャットの環境音の試し聞き（`docs/specs/sound-choice-samples.md`）を、プレビュー（iframe）を押したら止めるために、外のページの `blur` を使った。マウスの QA では止まったが、コードレビューで、スマホで体験画面をなぞって見回すと止まらず、プレビューの環境音と重なると分かった。

## 原因

タッチのフォーカスは、タップの後の合成のマウスイベントで移る。なぞる操作では合成されないので、`pointerdown`・`pointerup` は iframe に届いても、外の `blur` は起きない。`touch-action: none` の canvas を持つ生成ページでは、なぞる操作のほうがふつうに使われる。

## 学び

「プレビューに触れた」を外のページで知りたいときは、`blur` に頼らず、同じオリジンの iframe の `contentWindow` で `pointerdown` を受ける。受け口は中のページが入れ替わると消えるので、iframe を出す側で、開いたときと `load` のたびに付ける。読み込みに失敗したエラー画面は別オリジンで、触れるだけで例外になる（`src/components/PreviewPanel/PreviewPanel.tsx`）。iframe をまたぐ操作の QA は、マウスだけでなくタッチのドラッグでも確かめる。

## 昇格先

検討中: 1 件目。iframe をまたぐ操作がまた出たら `.claude/rules/frontend.md` に移す
