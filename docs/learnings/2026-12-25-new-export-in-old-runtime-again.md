# 前からある生成ページのファイルに export を足して、別のファイルから読む食い違いが 4 件目になった

## 起きたこと

- 2026-12-25 クリアのカードの共有（activeguild/chat-ar-generator の `docs/specs/find-game-clear-share.md`）で、`lp-share.js` に export を足し、`ar360.js` から名前で読んだ。コードレビューで、古い iPhone に前の `lp-share.js` が残っていると AR が始まらないと分かった（2026-12-24-renamed-export-breaks-cached-page.md と同じ）
- 2026-12-26 画像トラッキングの押したときの音（`docs/specs/image-tracking-tap-sound.md`）で、5 件目。`tap-sound.js` に関数を足して `image-tracking.js` から読んだ。コードレビューで見つかり、新しい `press-sound.js` に分けた
- 2026-12-26 画像トラッキングの部品を押して頼む機能（`docs/specs/chat-point-part.md`）で、6 件目。1 行の関数を `part-info.js` に移し、`ar360.js` と `image-tracking.js` の両方から読んだので、360 度のページまで始まらなくなるところだった。コードレビューで見つかり、使うファイルの中に書いた。前からあるファイルが返す物（`createPartInfo` の戻り値）に関数を足すときも、前のファイルには無いので `?.` で呼ぶ
- 2026-12-26 画像トラッキングのスクラッチ（`docs/specs/part-scratch.md`）で、7 件目。`scratch.js` の描き方と数え方に export を付け、新しい `part-scratch.js` から読んだ。コードレビューで見つかり、`scratch-surface.js` に分けた。新しいファイルから読むときも、読まれる側が前からあれば同じ

## 原因

同じ学びが 3 件あったが、書く前に読まなかった。型検査・単体テスト・ブラウザでの確認は、どれも新しいファイルどうしで動くので通る。

## 学び

- 共有する関数は、新しい名前のファイルに置く。前のファイルは、前からの名前を `export { copyUrl } from './share-url.js'` で残せばよい（前の `ar360.js` と組み合わさっても動く）

## 昇格先

検討中: 「main にあるランタイムのファイルに export を足し、別のファイルから名前で読んだら落とす」検査にできそう。main との差分を見る検査がまだ無いので、別の PR で形を決める
