# store.ts に足す import は拡張子が要る（関係するテストだけ流しても見つからない）

## 起きたこと

- 2026-12-22 一覧の 1 行を作る関数（`src/lib/projects/summary.ts`）を `src/lib/projects/store.ts` から拡張子なしで import したところ、関係するテスト（一覧・ストア・API）はすべて通り、全体の `pnpm test:coverage` の `scripts/dev.test.ts`「Node がそのまま読める」だけが `ERR_MODULE_NOT_FOUND` で落ちた（定期実行の日次改善の PR）。関連する既存の学び: `2026-12-04-node-script-import-extension.md`（2 件目）

## 原因

`store.ts` は `pnpm dev`（Node が TypeScript をそのまま読む）から辿られるモジュールで、import の解決が Node の規則（拡張子が必須）になる。Vitest は拡張子を補うので、`store.ts` のテストでは見つからない

## 学び

`src/lib/projects/`・`src/lib/server/` など `scripts/dev-server.ts` から辿られるモジュールに import を足したら `.ts` を付ける。抜けを捕まえるのは `scripts/dev.test.ts` だけなので、関係するテストだけで済ませず、コミット前に全体のテストを流す（今回も、この守りで PR の前に見つかった）

## 昇格先

済: `scripts/dev.test.ts`
