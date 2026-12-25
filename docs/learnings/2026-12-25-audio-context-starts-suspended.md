# AudioContext は、押した処理の中で作っても止まった状態で始まることがある

## 起きたこと

チャットの環境音の試し聞き（`docs/specs/sound-choice-samples.md`）で、「聞く」を押したときに `AudioContext` を作って鳴らした。コードレビューで、止まった状態（`suspended`）で始まるブラウザでは、ボタンが「止める」に変わるのに 12 秒間無音になると分かった。

## 原因

自動再生の制限で、Safari などは `AudioContext` を `suspended` で作ることがある。例外にはならず、時計が進まないだけなので、`try` / `catch` でも、Chromium で動かす QA でも気づけない。

## 学び

制作アプリや生成ページで `AudioContext` を作ったら、必ず同じ処理の中で `resume()` を呼び、断られたときの `catch` を付ける。生成ページの `runtime/ar360.js` の `initAudio` は、すでにこの形になっている。

## 昇格先

検討中: 1 件目。`AudioContext` を作る場所がまた増えたら `.claude/rules/frontend.md` に移す
