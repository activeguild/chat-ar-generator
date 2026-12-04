# 「受け入れたのに検出された」と手元で出ても、受け入れを外さない

## 起きたこと

- 2026-12-04 手元の `pnpm mutation:diff` が `src/lib/server/arLanServer.ts:11:45 '/' -> ''` を「accepted, but detected now - remove from mutator.accepted.json」と出したので受け入れを外したところ、CI の Mutation test ではこのミュータントが Survived になり失敗した（PR activeguild/chat-ar-generator#1）

## 原因

手元ではこのミュータントが RuntimeError（時間切れ）で終わり、mutator がそれを「検出」として数えていた。テストが落としたわけではなく、CI の速い環境では生き残る。受け入れの理由にも「手元では時間切れで検出扱いになることがある」と書いてあった

## 学び

「detected now」が RuntimeError・Timeout によるものなら、受け入れを外さない。外すのは、テストがそのミュータントを落とす（Killed になる）ことを確かめたときだけ。迷ったら受け入れの理由を読む

## 昇格先

不要: mutator の出力の読み方の問題で、静的チェックでは判定できない。CI が必ず落とすので取り残されることもない
