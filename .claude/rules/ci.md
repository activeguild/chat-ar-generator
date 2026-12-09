# CI のルール

## ゲート（`.github/workflows/ci.yml`）

| ジョブ   | 内容                                                        | 落ちる条件                                       |
| -------- | ----------------------------------------------------------- | ------------------------------------------------ |
| check    | `pnpm lint` / `typecheck` / `test:coverage` / `build`       | lint・型エラー、テスト失敗、カバレッジ 100% 未満 |
| mutation | mutator（PR は差分、`main` への push は全体）               | 生存ミュータントが 1 件以上                      |
| protected-files | PR の差分に保護対象（`.claude/hooks/protected-paths.ts`）が含まれるか（PR のみ） | 含まれていて `harness-change-approved` ラベルが無い |
| stack-order | 積み上げ PR のマージ順と段数（`scripts/check-stack-order.ts`。PR のみ） | base が `main` でない、積み上げが 4 段以上、base の連鎖が循環している、API で判定できない |
| security | `pnpm audit --audit-level high`、gitleaks                   | high 以上の脆弱性、秘密情報の検出                |
| sast     | Semgrep（`p/default` `p/typescript` `p/react` `p/secrets`） | 指摘が 1 件以上                                  |

ゲートを通すために、閾値・ルール・対象範囲を緩めない。

`protected-files` ジョブは、品質ゲート・ハーネスの設定の変更に人の承認を挟む最後の砦（フックは保護対象への Bash の書き換えを、`.claude` 配下の保護対象（フック・settings.json・settings.local.json・skills・agents・rules・検証の記録）・CLAUDE.md・`.claude` そのものを除いて見ない）。判定のスクリプトはベースのブランチのものを使う。`stack-order` も、判定のスクリプトはベースのブランチのものを使う。積み上げの子 PR は、親が `main` にマージされて base を付け替えるまで `stack-order` が赤い（想定どおり。親より先に子を `main` へ入れる事故を止める）。ブランチ保護（`protected-files` と `stack-order` を必須チェックに追加）と CODEOWNERS（オーナーは人が決める）はリポジトリの設定なので、Claude は変えずにユーザーへ依頼する。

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
