# ブラウザの自動翻訳は、クーポンコード・合言葉も書き換える

## 起きたこと

- 2026-12-24 クリアのカードに出したコードを `textContent` からコピーするようにしたところ（activeguild/chat-ar-generator の `docs/specs/find-game-clear-code.md`）、コードレビューで、自動翻訳を使う人には合言葉「さくら」が「Cherry Blossoms」のように変わって出て、そのままコピーされると分かった

## 原因

Chrome などのページの翻訳は、DOM の文字そのものを書き換える。見た目だけでなく、JavaScript が読む `textContent` も変わる

## 学び

- 生成ページに、文字のまま使う物（コード・URL・型番など）を出すときは、要素に `translate="no"` を付ける

## 昇格先

検討中: 1 件目。いま文字のまま使う物は、クリアのカードのコードだけ
