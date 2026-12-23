# 編集画面でも変えられる任意の設定は、プロンプトの「毎回書く」ではなくサーバーで引き継ぐ

## 起きたこと

- 2026-12-24 画像トラッキングに任意の設定 `target.showOnPc` を足し、Claude には「省くと消えるので毎回書く」と伝えていた。PR の後のコードレビューで、編集画面で付けた後にチャットで別のことを頼むと、Claude が書き忘れただけで公開ページのボタンが黙って消えると分かった（activeguild/chat-ar-generator#155）。関連: `2026-12-23-do-not-write-field-erases-manual-edit.md`

## 原因

画像トラッキングの書き出しは設定を丸ごと置き換える。近くの項目（`delay`・`features.tap`）の「毎回書く」という指示に合わせたが、指示は書き忘れの確率を下げるだけで、忘れたことは Claude にもユーザーにも伝わらない

## 学び

書き出しのツールに任意の項目を足すときは、省いたら前の値を残して結果の文で知らせる処理（`src/lib/chat/lpEntrance.ts`・`src/lib/chat/showOnPc.ts` の形）を一緒に足し、やめるときの書き方を値（`false`・`none`）で決める

## 昇格先

検討中: 画像トラッキングの `delay`・`orbit`・`features.tap` の引き継ぎは、開いている activeguild/chat-ar-generator#72 で扱っている。それが決まったら、引き継ぎを 1 か所にまとめられるかを見る
