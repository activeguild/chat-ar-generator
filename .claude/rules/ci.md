# CI のルール

## ゲート（`.github/workflows/ci.yml`）

| ジョブ   | 内容                                                        | 落ちる条件                                       |
| -------- | ----------------------------------------------------------- | ------------------------------------------------ |
| check    | `pnpm lint` / `typecheck` / `test:coverage` / `build`       | lint・型エラー、テスト失敗、カバレッジ 100% 未満 |
| protected-files | PR の差分に保護対象（`.claude/hooks/protected-paths.ts`）が含まれるか（PR のみ） | 含まれていて `harness-change-approved` ラベルが無い |
| stack-order | 積み上げ PR のマージ順と段数（`scripts/check-stack-order.ts`。PR のみ） | base が `main` でない、積み上げが 4 段以上、base の連鎖が循環している、API で判定できない |
| security | `pnpm audit --audit-level high`、gitleaks                   | high 以上の脆弱性、秘密情報の検出                |
| sast     | Semgrep（`p/default` `p/typescript` `p/react` `p/secrets`） | 指摘が 1 件以上                                  |

ゲートを通すために、閾値・ルール・対象範囲を緩めない。

GitHub Actions の分数を抑えるため（仕様は `docs/specs/ci-minutes-reduction.md`）:

- **ドラフトの PR では、上のジョブは 1 つも動かない**（全ジョブの `if` に `!github.event.pull_request.draft` があることは `scripts/should-run-full-mutation.test.ts` が検査する）。Ready にしたとき（`ready_for_review`）に全ジョブが動く。ドラフトのあいだの検証はローカルの `pnpm verify` と `pnpm mutation:diff` で行う
- **PR の差分のミューテーションテストは CI では動かさない**。Ready にする前にローカルで `pnpm mutation:diff` を実行する（`/create-pr` の Step 9）。実行し忘れは、下の全体のミューテーションテストが拾う
- 全体のミューテーションテストは `.github/workflows/mutation-full.yml` が動かす。毎週月曜 3:17（日本時間。週の境目の 3:00 より後）に起動し、`scripts/should-run-full-mutation.ts` が「偶数週か」「今の `main` のコミットで全体のジョブが成功した記録が無いか」（実行の履歴を `head_sha` で絞って API で読む）を判定して、両方満たすときだけ実行する。手動実行（`workflow_dispatch`）は常に実行する。判定のジョブと全体のジョブは分けておく（1 つにすると、判定で飛ばした回と全体が通った回が履歴で区別できない）。全体は mutator の action で動かす（`pull_request` 以外のイベントでは action が全体を実行する）。生存ミュータントが 1 件以上で失敗する

`protected-files` ジョブは、品質ゲート・ハーネスの設定の変更に人の承認を挟む最後の砦（フックは保護対象への Bash の書き換えを、`.claude` 配下の保護対象（フック・settings.json・settings.local.json・skills・agents・rules・検証の記録）・CLAUDE.md・`.claude` そのものを除いて見ない）。判定のスクリプトはベースのブランチのものを使う。`stack-order` も、判定のスクリプトはベースのブランチのものを使う。積み上げの子 PR は、親が `main` にマージされて base を付け替えるまで `stack-order` が赤い（想定どおり。親より先に子を `main` へ入れる事故を止める）。ブランチ保護（`protected-files` と `stack-order` を必須チェックに追加）と CODEOWNERS（オーナーは人が決める）はリポジトリの設定なので、Claude は変えずにユーザーへ依頼する。ただし今のプラン（GitHub Free の private リポジトリ）ではブランチ保護が使えず、必須チェックは無い（`docs/specs/ci-minutes-reduction.md`）。赤いチェックがあってもマージはできてしまうので、マージする人が CI の結果を見る。プランを変えてブランチ保護が使えるようになったら、上の 2 つを必須チェックにするよう依頼する。

`pnpm lint` は Biome・色の直書き検査・ゲート回避コメントの検査・仕様書の検査・Dependabot の見直し日の検査・学びの検査を**すべて必ず実行**し、どれかが失敗すれば失敗する。`a && b` でつなぐと、a が落ちたときに b のメッセージが出ず、原因が1つ隠れる。

## Biome

- Markdown は Biome の対象外にしている（`biome.json` の `files.includes`）。Biome の整形は YAML フロントマターを理解せず、`.claude/` 配下のルール・スキル・エージェントの先頭（`---` の直後）に空行を入れたり、`paths:` を見出しに変えたりして壊す
- プラグイン（`lint/*.grit`）を足したら、違反するコードと違反しないコードの両方で実際に検出されるかを確かめる（構文エラーは「Failed to compile the Grit plugin」としか出ない）

## 依存のバージョン

- `vitest` と `@vitest/coverage-v8` は**同一バージョンに固定**する（`^` を付けない）。片方だけ上がると内部 API の不一致で `TypeError` になる。Dependabot も同じ PR で上げる設定にしてある
- pnpm のバージョンは `package.json` の `packageManager` が基準（CI の `pnpm/action-setup` はここを読む）。Node は `.node-version`
- mutator は Node 24 以上が必要
- `pnpm install` で postinstall を実行してよいパッケージは `package.json` の `pnpm.onlyBuiltDependencies` に列挙する。追加するときは理由を PR に書く

## GitHub Actions

- アクションはコミット SHA で固定し、後ろにバージョンをコメントで書く（Dependabot が更新する）
- `permissions` は既定で `contents: read`。必要なジョブにだけ足す
- `actions/upload-artifact` はディレクトリ構造を保ったまま上げる。download の `path` に同じディレクトリを指定すると二重にネストする（`coverage/coverage/...`）ので、`path: .` で展開する
- matrix を fail-fast で回すと、片方の失敗でもう片方が cancelled になり失敗が報告されない。「報告された失敗を全部直したのに赤い」ときは、cancelled 側を疑う

## Vitest のカバレッジ

- `coverage.include` はプロジェクトルート（`test.root` を変えた場合はその root）からの相対パスで書く。root を二重に含めると（root が `src` なのに `src/**` と書くなど）対象ファイルが見つからず、正しく測れない

## デプロイ

デプロイの仕組みはまだ無い（ローカルで検証する）。デプロイ先を決めるときは `/spec` で決め、ワークフローとこのファイルに足す。
