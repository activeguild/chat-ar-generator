# テストルール

## 原則

- **テストは必ず書く。カバレッジは常に 100%**（lines / functions / branches / statements）。`pnpm test:coverage` が閾値で落ちる
- カバレッジは「実行された」ことしか示さない。期待値まで検証できているかは、テストを書く人がアサーションで担保する
- カバレッジ・型チェックを無効化するコメント（`v8 ignore`、`@ts-expect-error` など）と、`it.skip` / `it.only` は lint が落とす。`coverage.exclude` への追加など、テストを通すための設定変更もしない。どうしても実行できない行があるときはユーザーに相談する
- テストは実装と同じディレクトリに `*.test.ts(x)` で置く
- 対象はアプリ本体（`src/`）だけではない。品質ゲートを支える開発用コード（`scripts/`・`.claude/hooks/`）も、同じくカバレッジ 100% の対象。安全装置にテストが無いと、抜け穴があっても気づけない

## 書き方

- 期待値は**仕様から**決める。実装の出力を貼り付けて期待値にしない
- 非同期の関数は、成功だけでなく**失敗時の挙動**も必ず書く。例外を伝播させる関数は reject が呼び出し元へ届くことを、握りつぶす関数はその戻り値とログを固定する
- ステータスコードだけ・存在確認だけのアサーションにしない。本文・表示内容・呼び出しの引数まで見る
- 境界は両側を見る（ちょうど / +1 / -1）
- 期待値に使う入力は、狙った分岐を本当に通るか確かめる（「sudo を含む別の単語」のつもりで `pseudo` と書いても `sudo` は含まれない）。実装を手で壊してテストが落ちるかを見るのが確実
- 角度を求める関数は、180 度をまたぐ場合を必ず見る（`Math.atan2` や Euler から読んだ角度は -180 度に折り返す）。動きの途中の値は、1 フレームごとに進めて隣との差が跳ねないことを見る
- 粒子のように多い物を何コマも調べるときは、1 つずつ `expect` を呼ばず、コマごとの最大・最小を求めて 1 回で見る（`expect` は数十万回で数秒かかり、遅い CI で時間切れになる）
- 数 MB の Buffer の一致は `expect(a.equals(b)).toBe(true)` で見る。`toEqual` は 1 バイトずつ比べ、10 MB で約 4 秒かかってタイムアウトの元になる
- `try { ... } catch { return null; }` のように失敗を握りつぶす関数は、失敗時の戻り値を呼び出し側が区別できる値にし、その値をテストで固定する（`.claude/hooks/tool-input.ts` は `{}` を返す）

## React（Vitest + Testing Library + jsdom）

- `test/setup.ts` が各テスト後に `cleanup()` とモックの復元を行う。**`setupFiles` から外さない**（Vitest の `globals` を使っていないので、Testing Library の自動 cleanup は効かない。外すと前のテストの DOM が残り、`getBy*` が複数一致で落ちる）
- 要素はロール・ラベル・表示テキストで取得する（`getByRole` 優先）
- `useEffect` の中の非同期処理は、`findBy*` で結果を待ってからアサートする。待たないと副作用の完了前に走って不安定になる
- jsdom では `<dialog>` は `.showModal()` を呼ばないとアクセシビリティツリーに現れない
- **CSS だけの変更はテストで検証できない**。コンパイル後の SCSS は jsdom に入らないので、`toHaveStyle` は修正の前後で結果が変わらない偽のテストになる。見た目は QA のスクリーンショットで確かめる。テストでは「どのクラスが付くか」までを見る

## Next.js

- Route Handler のテストは、ファイル先頭に `// @vitest-environment node` を書き、`route.ts` が export する関数（`GET` など）を直接呼ぶ（リクエストを受け取るものには `new Request(...)` を渡す）。ステータス・`content-type`・本文まで見る
- 環境変数は `vi.stubEnv` で差し替える（`test/setup.ts` が各テスト後に戻す）。`process.env` に直接代入しない
- Server Component のうち同期のものは、Client Component と同じく `render` で描画する。子の Client Component は `vi.mock` で差し替えてよい（子は子のテストで見る）
- `layout.tsx` のように `<html>` を返すものは、`react-dom/server` の `renderToStaticMarkup` で文字列にして確かめる（`render` は `<div>` の中に描画するため）
- 非同期の Server Component（`async function Page()`）は Testing Library で描画できない。データを取る処理を関数に切り出して単体テストし、表示は QA で確かめる
- `next/navigation` などのフックを使う部品は、`vi.mock('next/navigation', ...)` で差し替える
