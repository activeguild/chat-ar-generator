# Turbopack は Worker の workerData を展開して作り替えるので、Buffer をじかに渡すと壊れる

## 起きたこと

かざす画像の読み取りを `node:worker_threads` の別スレッドに移したら、単体テストはすべて通ったのに、開発サーバーでは正しい画像まで 500 になった。QA とコードレビューで分かった。

## 原因

`new Worker(join(process.cwd(), …))` のように書いても、Turbopack はこれを見つけて、スレッドの中身をバンドルする。そのとき `workerData` を `{ ...workerData, __turbopack_globals__ }` に作り替えるので、Buffer は 1 バイトずつの項目を持つオブジェクトに変わる。大きい画像では、この展開だけで数秒サーバーが止まる。Vitest はこの変換を通らないので、本物のスレッドを立てるテストでも見つからない。

## 学び

- `workerData` は必ず `{ image: data }` のようなオブジェクトで包む。展開されるのは 1 段だけなので、中の Buffer は壊れない
- スレッドを使うコードは、`pnpm dev` と `pnpm build` + `next start` の両方で実際に動かして確かめる

## 昇格先

検討中: 1 件目。スレッドを使う所が増えたら `.claude/rules/api.md` に移す
