# zod の enum は、文字列でない値だと enum ではなく型の誤りを出す

## 起きたこと

- 2026-12-09 set_ar_config の検証エラーを日本語にするとき、`invalid_enum_value` だけを訳した。QA の観点出しで、形を `null`・天体を `true`・目盛りの位置を `1` にすると「background.celestial: 'sun' | 'moon' | 'none' にしてください」と、引用符つきの並びのまま返ることが分かった
- 関連: `2026-12-09-tool-error-message-coverage.md`

## 原因

zod 3 の `z.enum` は、値が文字列でないと `invalid_enum_value` ではなく `invalid_type` を出し、`expected` に選択肢を `'a' | 'b'` の形でつないだ文字列を入れる（`util.joinValues`）。errorMap はスキーマを受け取らないので、`invalid_type` の `expected` が型の名前（string・integer など）だけだと思い込み、型の名前を引く表に無ければ「{expected} にしてください」に落としていた。

## 学び

- zod の誤りの種類は、スキーマの種類ではなく入力の種類で変わる。errorMap で訳すときは、スキーマの項目ごとに「正しい型で範囲外の値」と「違う型の値（数・null・真偽値・オブジェクト）」の両方を流して、出る誤りの種類を確かめる
- `safeParse` に渡した errorMap は、スキーマに付けた errorMap より優先される（`.regex(re, "…")` のように検査に直接書いた文だけは errorMap を通らない。`required_error` はスキーマの errorMap になるので、渡した errorMap に負ける）。項目ごとに文を変えたいときも、渡す errorMap の中で分ける

## 昇格先

済: `src/lib/ar360/config.ts`、`src/lib/ar360/config.test.ts`
