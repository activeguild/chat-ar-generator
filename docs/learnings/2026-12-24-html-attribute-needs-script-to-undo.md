# HTML に書いた「押せない」は、前のプログラムが残っていると誰も外さない

## 起きたこと

- 2026-12-24 AR ページの開始画面の間、裏のボタンを選べなくするため、HTML に `inert` を書き、開始のときに JavaScript で外すようにした（activeguild/chat-ar-generator の `docs/specs/ar-keyboard.md`）。コードレビューで、書き出し直した ZIP を同じ場所に上書きすると、ブラウザに残った前の `ar360.js` と新しい `index.html` が組み合わさり、体験中のボタンがずっと押せなくなると分かった

## 原因

生成ページの HTML と JavaScript は別のファイルで、URL に版が付いていない。置き先のキャッシュの設定しだいで、片方だけ新しくなる

## 学び

- 生成ページの HTML に、JavaScript が外す前提の状態（`inert`・`hidden`・`disabled`）を新しく書かない。付けるのも外すのも同じ JavaScript に置けば、どの組み合わせでもどちらも起きないだけで済む
- 開始ボタンの `disabled` は始めの版からあり、どの版の JavaScript も外すので問題にならない

## 昇格先

検討中: 1 件目。生成ページの JavaScript の URL に版を付ければ、この種類の食い違いは起きなくなる
