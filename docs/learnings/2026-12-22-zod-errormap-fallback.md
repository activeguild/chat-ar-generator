# zod の errorMap は扱わない誤りに既定の英語を返すので、最後の受け皿も日本語にする

## 起きたこと

- 2026-12-22 周囲の演出の種類を足した PR の QA で、`features.ambient.type` に `rain` を書くと、編集の API の 400 の本文と Claude への誤りの文に zod の既定の英語（`Invalid discriminator value. Expected ...`）が出ていた。書けない項目・固定の値の違い・型の一部（`string にしてください`）も英語のままだった

## 原因

`src/lib/ar360/config.ts` の `errorMap` が、作ったときに出会った誤り（型・上限・下限）だけを日本語にし、残りを `ctx.defaultError`（zod の英語）に流していた。テストもその 3 種類の誤りしか作っておらず、英語が出る経路が見えなかった。

## 学び

外に出す文を変換する関数は、知っている場合だけを直すのではなく、最後の受け皿（どれにも当たらないとき）を日本語の決まった文にする。zod の誤りの種類（`ZodIssueCode`）ごとに、スキーマで実際に起こり得るものを洗い出してテストに入れる。種類の項目（`discriminatedUnion`）の誤りには受け取った値が入らないので、`ctx.data` から取り出す。列挙（`z.enum`）に文字列でない値が来ると、zod は `invalid_enum_value` ではなく `invalid_type`（expected が `'a' | 'b'` の文字列）を返すので、型の誤りの側でも選べる値を示さないと情報が消える（コードレビューの指摘）。長い値を切るときは `slice` ではなく `Intl.Segmenter` の書記素で切る。UTF-16 で切ると絵文字の片割れが残り、その文を返す Claude の API が 400 で断る。code point（`Array.from`）で切っても国旗・家族の絵文字は途中で切れる（PR 後のコードレビューの指摘）。

## 昇格先

検討中: 1 件目。zod を直接使う誤りの文が他に増えたら、`ctx.defaultError` を返すコードを lint で落とせないかを考える
