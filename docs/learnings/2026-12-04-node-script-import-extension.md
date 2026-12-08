# Node がそのまま読むスクリプトから辿る import に、拡張子の無いものが混ざると起動で落ちる

## 起きたこと

- 2026-12-04 プロジェクトの保存（`src/lib/projects/store.ts`）に設定の検証を足すため `../ar360/config` を import したところ、`pnpm dev`（`node scripts/dev.ts`）が `ERR_MODULE_NOT_FOUND` で起動しなくなった。`scripts/dev-server.ts` → `arLanServer.ts` → `arFiles.ts` → `store.ts` と辿られるため。Vitest・型チェック・`next build` はすべて通っていた（PR 作成前）

## 原因

`pnpm dev` は Node の型の除去で TypeScript をそのまま実行するので、import の解決は Node の規則（拡張子が必須）になる。Vitest と Next はバンドラーの規則で拡張子を補うため、同じコードでも通ってしまう

## 学び

`scripts/` から辿られるモジュールに import を足すときは、拡張子（`.ts`）を付ける。拡張子の抜けはテストでは見つからないので、実際に Node でスクリプトを読み込むテスト（`scripts/dev.test.ts` の「Node がそのまま読める」）で守る

## 昇格先

済: `scripts/dev.test.ts`
