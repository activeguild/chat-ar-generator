# chat-ar-generator

チャットでユーザーにヒアリングしながら、AR の Web ページを構築・配信するシステム。作れる AR は画像トラッキング / 平面検出（タップ配置）/ 360 度の 3 種類で、**まずは 360 度から**作り、ローカルで検証を重ねる（概要は `README.md`）。

## 技術スタック

- Node.js 24 / pnpm / TypeScript
- Next.js 16（App Router）+ React 19、CSS Modules + SCSS
- API: Route Handler（`src/app/api/**/route.ts`）
- Claude との対話: Anthropic API（`@anthropic-ai/sdk`、モデル `claude-opus-5-5`）。**サーバー側からだけ呼ぶ**（キーは `.env.local` の `ANTHROPIC_API_KEY`、または `ant auth login`）
- チャット UI: A2UI（`@a2ui/react`）
- 生成する AR ページ: three.js（単体で動く Web ページとして出力する）
- データ: ローカルのフォルダ（`data/` にプロジェクトと履歴、`output/` に生成した AR ページ。どちらもコミットしない）。DB・外部ストレージ・エラー監視は未導入（入れるときは `/spec` で決める）
- デプロイ: まだしない（ローカルで検証する）
- 品質: Biome（lint + format）/ Vitest（カバレッジ 100%）/ mutator（ミューテーションテスト）/ gitleaks / Semgrep / pnpm audit

構成（予定）: チャット画面（A2UI）→ Route Handler → Anthropic API → AR ページを `output/` に生成。具体的な形は機能ごとに `/spec` で決める。

## ディレクトリ

| パス              | 内容                                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------- |
| `src/app/`        | App Router（ページ・レイアウト・Route Handler の `/api/*`）                                                    |
| `src/components/` | 部品（`<Name>/` に `.tsx`・`.module.scss`・`.test.tsx`）                                                       |
| `src/lib/`        | 画面と API の両方が使う型・関数（`api/` に画面からの API 呼び出し）                                            |
| `src/styles/`     | `_variables.scss` にデザイントークン                                                                           |
| `runtime/`        | 生成ページに入れる JavaScript と CSS（素の three.js）と、編集画面の 3D ビュー（`scene-editor.js`。`/editor/` で配る）。ブラウザでしか動かないため単体テストのカバレッジの対象外。変えたら QA でブラウザ（Playwright）の画面操作で確かめる |
| `test/`           | テストの共通セットアップ（`setup.ts`）                                                                         |
| `scripts/`        | 検査スクリプト（色の直書き、ゲート回避コメント、仕様書、Dependabot の見直し日、学び）                          |
| `lint/`           | Biome のプラグイン（`new Function` の検出）                                                                    |
| `mutators/`       | mutator のプラグイン                                                                                           |
| `.claude/hooks/`  | Claude Code のフック（破壊的コマンドの停止、品質ゲートの設定変更の確認（保護対象は `protected-paths.ts` に一元化）、検証の実行記録（`run-verified.ts`）が無いまま終えるのを止める） |
| `design.md`       | UI デザイン仕様（いまは雛形）。UI を触るときは必ず読む                                                         |
| `docs/specs/`     | 機能要望から確定した仕様書（機能ごとに 1 ファイル。形は `README.md`、`pnpm lint` が検査する）                  |
| `docs/learnings/` | 開発中の学び・気づき（1 件 1 ファイル。いつ書くか・昇格のしかたは `README.md`、形は `pnpm lint` が検査する）  |
| `data/`・`output/` | 実行時に生成するデータ・AR ページ（gitignore 済み）                                                           |

## コマンド

| コマンド                           | 内容                                                                   |
| ---------------------------------- | ---------------------------------------------------------------------- |
| `pnpm dev`                         | 開発サーバー（http://localhost:3000、localhost だけ）と、生成ページだけを LAN の 3001 番に出すサーバー（`scripts/dev.ts`） |
| `pnpm dev:https`                   | `pnpm dev` の HTTPS 版（スマホでカメラ・センサーを確かめる）            |
| `pnpm lint` / `pnpm lint:fix`      | Biome（+ `lint/*.grit`）、色の直書き検査、ゲート回避コメントの検査、仕様書の検査、Dependabot の見直し日の検査、学びの検査 |
| `pnpm typecheck`                   | `tsc --noEmit`                                                         |
| `pnpm test` / `pnpm test:coverage` | Vitest。`test:coverage` は 100% 未満で失敗する                         |
| `pnpm mutation:diff`               | 比較の基準（`scripts/resolve-base.ts`。積み上げの子 PR は親のブランチ、それ以外は `origin/main`）との差分だけミューテーションテスト（生存 1 件で失敗） |
| `pnpm mutation`                    | 全体のミューテーションテスト                                           |
| `pnpm verify [script...]`          | lint / typecheck / test:coverage / build を 1 つずつ実行し、終了コードと作業ツリーの指紋を記録する（Stop フックが根拠にするのはこの記録だけ。`.claude/verification/`、gitignore 済み） |
| `pnpm qa:install` / `pnpm qa:check [url]` | QA 用の Chromium のインストールと、Playwright・Chromium・対象 URL への到達の確認 |
| `pnpm build`                       | 本番ビルド（`next build`。環境名とコミット SHA は `APP_ENVIRONMENT` / `APP_VERSION` で埋め込む） |

## ブランチと検証

- 長く残るブランチは `main` だけ（`staging` も stg 環境も無い）。PR は作業ブランチから `main` 向けに作る。「検証できる 1 単位」ごとに PR を切り、積み上げる子 PR だけは親の作業ブランチ向けに作る（最大 3 段。手順と基準は `/create-pr` の「積み上げ PR」、仕様は `docs/specs/stacked-pr-workflow.md`）
- `main` へのマージは人が行う。Claude はマージしない
- 検証はローカル（`pnpm dev` の開発サーバー）で行う。デプロイの仕組みはまだ無い
- CI（`.github/workflows/ci.yml`）は PR と `main` への push で動く。**ドラフトの PR では動かず、Ready にしたときに動く**。PR の差分のミューテーションテストは CI に無く、Ready の前にローカルで `pnpm mutation:diff` を実行する。全体のミューテーションテストは `.github/workflows/mutation-full.yml` が 2 週間に 1 回動かす（仕様は `docs/specs/ci-minutes-reduction.md`）
- Dependabot の更新 PR も `main` 向けに作られ、人がマージする（README の「依存の更新」）

## ユーザーとのやりとり

- ユーザーへの返信（チャットの文・質問・報告）は必ず日本語で書く。ユーザーは英語を読めない。コード・コマンド・識別子はそのままでよい

## 開発ルール

@.claude/rules/frontend.md
@.claude/rules/api.md
@.claude/rules/testing.md
@.claude/rules/security.md
@.claude/rules/comments.md
@.claude/rules/subagent-report.md

CI・ワークフローを触るときは `.claude/rules/ci.md` も読む。

## ルールの置き場所

**機械的に検査できるルールは、文書やスキルではなく静的チェックに入れる。**
文書に書いたルールは読み飛ばされるが、lint は必ず落ちる。

- 新しいルールを足したくなったら、まず lint で検査できないかを考える
  1. Biome の既存ルール（`biome.json`）
  2. Biome のプラグイン（`lint/*.grit`。コードの形で検出できるもの）
  3. 検査スクリプト（`scripts/check-*.ts`。コメントや SCSS など、テキストで検出するもの。テスト必須）
  4. TypeScript の設定（`tsconfig.json`）、Semgrep（CI）
- `.claude/rules/` に書くのは、判断が必要で機械的に検査できないものだけ
- レビューや QA で同じ指摘が2回出たら、静的チェックにできないかを検討する
- 開発中の学び・気づきは `docs/learnings/` に残し、ルール化できるものはこの順で昇格する（`docs/learnings/README.md`）
- 静的チェックにしたルールは、文書側の記述を「lint が検査する」の1行に置き換える（二重管理しない）

## 開発の流れ（1ループ）

0. **仕様**: 機能要望（機能の追加・振る舞いの変更）を受けたら、**頼まれなくても** `/spec` を実行する。不明点はユーザーに質問し、答えが出るまで実装に入らない。確定した仕様は `docs/specs/<name>.md` に残し、実装と同じ PR に入れる
1. **実装**: 失敗するテストを先に書いてから実装する
2. **検証**: `verify-completion` スキル（`pnpm verify` で lint / typecheck / カバレッジ 100% / build を実行・記録し、差分の生存ミュータント 0 を確かめる）。サブエージェントの報告は裏を取る（`.claude/rules/subagent-report.md`）
3. **QA**: `/create-pr` が次を回す
   1. `/qa-plan` で QA チェックリストを作る（仕様から期待値を決め、その後で差分を見る）
   2. `/qa-run` でチェックリストを実際の画面・API で実行する
   3. NG（バグ）は**必ず直す**。根本原因を調べ、再現するテストを足してから直す
   4. 直したら 2 の検証をやり直し、**チェックリストを最初から全項目流し直す**。NG が 0 になるまで繰り返す
4. **PR**: 実行結果つきのチェックリストを本文に貼って、`main` 向け（子 PR は親のブランチ向け）のドラフト PR を作る。PR は「検証できる 1 単位」（単独で lint・型・カバレッジ 100%・生存ミュータント 0 を満たし、目的が 1 つ）で切り、子 PR でも 3・5 を省略しない
5. **コードレビュー**: PR を作ったら `/code-review` を実行する（`/create-pr` の Step 7）。重大な指摘（`important`）は 3 と同じ原則で直し、0 になるまで流し直す。0 になるまでドラフトを外さない
6. **Ready と報告**: ドラフトの PR では CI が動かない（GitHub Actions の分数を抑えるため。`docs/specs/ci-minutes-reduction.md`）。重大な指摘が 0 で、ローカルの `pnpm verify` と `pnpm mutation:diff` が通ったらドラフトを外し（Ready）、CI を動かす。CI が落ちたら Ready のまま直す。CI がすべて通ったらユーザーに報告する（`/create-pr` の Step 9）。`main` へのマージは人が行う

作業の中で分かったこと（根本原因・QA の NG・レビューの `important`・3 回の失敗など）は、**頼まれなくても** `docs/learnings/` に 1 件足す。いつ書くか・どの PR に入れるか・昇格のしかたは `docs/learnings/README.md`。

PR を作る = 3 まで終わっている、という状態を保つ。QA を飛ばして PR を作らない。

## IRON LAWS（絶対遵守）

- **NO IMPLEMENTATION ON AN AMBIGUOUS SPEC** — 仕様の不明点は推測で埋めずに質問し、確定した仕様を `docs/specs/` に残してから実装する
- **NO PRODUCTION CODE WITHOUT A FAILING TEST FIRST** — テストを書いてから実装する
- **NO FIXES WITHOUT ROOT-CAUSE INVESTIGATION** — 根本原因を特定してから直す（`systematic-debugging` スキル）
- **NO COMPLETION CLAIMS WITHOUT FRESH VERIFICATION EVIDENCE** — テスト・リンターを今実行した結果を見てから完了と言う
- **NO CONFIG CHANGES TO PASS TESTS** — テストやゲートを通すために設定（カバレッジ閾値・lint ルール・mutator の対象など）を変えない
- **STOP AFTER 3 FAILED ATTEMPTS** — 同じやり方で3回失敗したら、設計から見直してユーザーに相談する

## 禁止事項

- Claude が PR を `main` にマージすること（マージは人が行う）
- 外部サービス（Anthropic の Console・GitHub のリポジトリ設定など）の設定を Claude が変えること（ユーザーに依頼する）
- `main` への直接 push、`--force` での push（自分の作業ブランチを作り直すときだけ `--force-with-lease` を使う）
- 秘密情報（API トークン・パスワード等）をコード・設定・ドキュメント・PR に書くこと。アプリの秘密情報（`ANTHROPIC_API_KEY` など）は `.env.local`（コミットしない）で扱う
- テストを skip / 削除してゲートを通すこと
