# 数 MB の Buffer を toEqual で比べると、1 回で数秒かかる

## 起きたこと

- 2026-12-11 全体のテストを流すと、`src/lib/server/projectService.test.ts` の「360 度背景のカードでも、背景の上限を超える画像は保存しない」が 3 回に 1 回ほど 5 秒のタイムアウトで落ちた。単体で流しても 4.3 秒かかり、上限ぎりぎりだった（activeguild/chat-ar-generator#46）

## 原因

- 保存した 10 MB の画像を `expect(buf).toEqual(edge)` で比べていた。Vitest の `toEqual` は Buffer を 1 バイトずつ比べるので、10 MB で約 4.3 秒かかる（`Buffer.equals` なら 0.4 ミリ秒）。隣の 6 MB のテストも 2.2 秒かかっていた。全体を並列で流して CPU が混むと 5 秒を超える

## 学び

- 上限の確認などで数 MB の Buffer を作るテストでは、中身の一致を `expect(a.equals(b)).toBe(true)` で見る。差分の表示は無くなるが、1 バイト違えば落ちることは変わらない（手で壊して確かめた）
- タイムアウトで時々落ちるテストは、まず単体での所要時間を `--reporter=verbose` で見る。上限の近くまで時間を使っているなら、待ち時間を延ばすのではなく時間を使っている所を測って直す

## 昇格先

済: `.claude/rules/testing.md`
