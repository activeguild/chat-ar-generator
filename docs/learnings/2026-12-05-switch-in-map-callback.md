# 配列の map の中で switch を書くと、すべての種類を返していても Biome が落とす

## 起きたこと

- 2026-12-05 LP の部品（8 種類）を HTML にする処理を `blocks.map((block) => { switch (block.type) { ... } })` と書いたところ、TypeScript はすべての種類を返していると判定したのに、`pnpm lint` が `useIterableCallbackReturn`（「すべての経路で値を返していない」）で落ちた（activeguild/chat-ar-generator#1）

## 原因

Biome はコールバックの中の switch が型のすべての種類を扱っているかを判定せず、default の無い switch の後ろに「何も返さない経路」があると見なす

## 学び

種類ごとに分ける switch は、map のコールバックの中に書かず、戻り値の型を書いた別の関数に切り出して map から呼ぶ（`page.ts` の `blockHtml`）。default を足して黙らせると、種類を増やしたときに TypeScript の網羅の検査が効かなくなる

## 昇格先

不要: lint がすでに落とすので、取り残されることはない
