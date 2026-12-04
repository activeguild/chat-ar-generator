# テストルール

## 原則

- **テストは必ず書く。カバレッジは常に 100%**（lines / functions / branches / statements）。`pnpm test:coverage` が閾値で落ちる
- カバレッジは「実行された」ことしか示さない。期待値を検証できているかは mutator が確かめる。**差分の生存ミュータントは 0** にする（`pnpm mutation:diff`）
- カバレッジ・ミューテーション・型チェックを無効化するコメント（`v8 ignore`、`mutator-disable`、`@ts-expect-error` など）と、`it.skip` / `it.only` は lint が落とす。`coverage.exclude` への追加など、テストを通すための設定変更もしない。どうしても実行できない行があるときはユーザーに相談する
- テストは実装と同じディレクトリに `*.test.ts(x)` で置く
- 対象はアプリ本体（`src/`）だけではない。品質ゲートを支える開発用コード（`scripts/`・`mutators/`・`.claude/hooks/`）も、同じくカバレッジ 100%・生存ミュータント 0 の対象。安全装置にテストが無いと、抜け穴があっても気づけない

## 書き方

- 期待値は**仕様から**決める。実装の出力を貼り付けて期待値にしない
- 非同期の関数は、成功だけでなく**失敗時の挙動**も必ず書く。例外を伝播させる関数は reject が呼び出し元へ届くことを、握りつぶす関数はその戻り値とログを固定する
- ステータスコードだけ・存在確認だけのアサーションにしない。本文・表示内容・呼び出しの引数まで見る
- 境界は両側を見る（ちょうど / +1 / -1）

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

## ミューテーションテスト（mutator）

- 生存ミュータントは「テストが弱い」という指摘。**アサーションか入力を足して kill する**のが基本（手順は `mutation-test-loop` スキル）
- どの入力でも観測できない等価ミュータントだけ、`pnpm exec mutator accept <key> --reason "<理由>"` で受け入れる。`mutator.accepted.json` はコミットする。「テストを書くのが面倒」は理由にならない
- React hooks の依存配列は `mutators/react-hook-deps.ts` で対象外にしている（過不足は Biome の `useExhaustiveDependencies` が検査する）
- ログ出力だけのコード（`console.*`）は mutator が自動で対象外にする
- **テストの中で `vi.resetModules()` + 動的 import を使ってモジュールを読み直すと、トップレベルの定数（正規表現・Set など）のミュータントが検出されない**ことがある。関数のテストは通常の import で書き、読み直しは「読み込み時の副作用」を確かめるテストだけに使う
- `try { ... } catch { return null; }` の `catch` は「空にしても結果が同じ」等価ミュータントになりやすい。失敗時の戻り値を、呼び出し側が区別できる値にする（`.claude/hooks/tool-input.ts` は `{}` を返し、空にすると呼び出し側が落ちる）
- 期待値に使う入力は、狙った分岐を本当に通るか確かめる（「sudo を含む別の単語」のつもりで `pseudo` と書いても `sudo` は含まれない）。生存ミュータントを手で適用してテストが落ちるかを見るのが確実
