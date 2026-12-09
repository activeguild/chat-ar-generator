---
name: create-pr
description: Use when implementation and tests are complete and a pull request needs to be created. 検証 → QA チェックリスト作成 → QA 実行 → バグ修正 → 再実行のループを NG が 0 になるまで回し、結果つきのチェックリストを本文に入れてドラフト PR を作る。
user-invocable: true
args: "[issue_number]"
---

# create-pr

PR を作ることは「QA まで終わっている」ことを意味する。このスキルは次のループを1単位として実行する。

```
検証 → QA チェックリスト作成 → QA 実行 ─┬─ NG あり → 根本原因 → テスト追加 → 修正 ─┐
  ↑                                      │                                          │
  └──────────────────────────────────────┼──────────────────────────────────────────┘
                                         └─ NG 0 → コミット → push → ドラフト PR → コードレビュー（重大な指摘 0 まで）→ ローカルで最終検証 → Ready（ここで CI が動く）→ CI 成功 → ユーザーに報告（main へのマージは人）
```

**ドラフトの PR では CI が動かない**（GitHub Actions の分数を抑えるため。仕様は `docs/specs/ci-minutes-reduction.md`）。ドラフトのあいだの根拠はローカルの検証だけなので、Ready にする前に必ず `pnpm verify` と `pnpm mutation:diff` を実行し直す。

`{branch_dir}` はブランチ名の `/` を `-` に置換したもの。作業ファイルは `tmp/{branch_dir}/`（gitignore 済み）に置く。

## Step 1. 検証

`verify-completion` スキルのコマンドをすべて実行し、すべて通ることを確認する。

## Step 2. QA チェックリストを作る

`/qa-plan` を実行して `tmp/{branch_dir}/qa-checklist.md` を作る。

- 「テストが無い・弱い項目」「仕様と実装の食い違い」があれば、ここで直す（テストを先に書く）。直したら Step 1 に戻る
- 「仕様の確認事項」があれば、ユーザーに確認する。答えが出るまで、その項目に関わる実装を推測で確定させない。答えは `docs/specs/` の仕様書の「決定事項」（と必要なら受入基準）に足す
- Tier `none`（アプリの挙動が変わらない）の場合は、Step 3 を飛ばして Step 5 へ進む

## Step 3. QA を実行する

`/qa-run` を実行し、結果を `tmp/{branch_dir}/qa-checklist.md` に反映する（対象はローカルの開発サーバー。実行場所が `ローカル` の項目）。

`人が実行` の項目は、Claude は実行しない（人が確かめる）。

## Step 4. NG を直して、流し直す

NG が 1 件でもあれば:

1. `systematic-debugging` スキルで根本原因を特定する（症状を消すだけの修正をしない）
2. **その NG を再現する失敗テストを先に書く**。自動テストで再現できない NG（見た目など）は、その理由を書く
3. 直す
4. 分かったことを `docs/learnings/` に残す（`systematic-debugging` の「学びを残す」）
5. **Step 1 に戻り、検証をやり直す**
6. 開発サーバーを再起動して `/qa-run` を**全項目**流し直す（NG だった項目だけにしない。修正が別の項目を壊していないかを見る）

NG が 0 になるまで繰り返す。

- 同じ NG が 3 回直らなかったら、修正を重ねずに止めて、設計の問題としてユーザーに相談する（試して効かなかったことを `docs/learnings/` に残す）
- 「未確認」が残る場合は、理由を PR 本文に書く。ローカルで確かめられるのに未確認のまま PR を作らない（`人が実行` の項目が未実行なのは、PR を作る妨げにならない）
- 直す過程で仕様そのものの問題が見つかったら、期待値を書き換えずにユーザーに確認する

## Step 5. コミットして push する

- 変更をコミットする（メッセージは「何を・なぜ」。Issue があれば番号を書く）
- `main` へは push しない。作業ブランチへ push する

## Step 6. ドラフト PR を作る

PR の向き先（base）は、通常は `main`。積み上げの子 PR は親のブランチ（「積み上げ PR」の節）。`node scripts/resolve-base.ts` が出す基準に対応させる（`origin/main` なら base は `main`。親のブランチ名ならその名前）。`.github/pull_request_template.md` の見出しに沿って本文を書く。

- **仕様書**: この PR で作った・更新した `docs/specs/` の仕様書へのリンク。機能要望でない PR は「なし（{理由}）」

- **QAチェックリスト**: `tmp/{branch_dir}/qa-checklist.md` の内容をそのまま貼る（実行結果つき）。何周目で全項目 OK になったか、途中で見つけて直した NG を1行ずつ添える
- **学び**: この PR で足した・更新した `docs/learnings/` のファイルと昇格先。無ければ「なし」
- **検証**: Step 1 のコマンドを最後に実行した結果でチェックを付ける
- スクリーンショットは PR にアップロードできる場合だけ貼る。ローカルのパス（`tmp/...`）を証拠として貼らない

## Step 7. コードレビュー

PR を作ったら `/code-review` を実行する（ドラフトのあいだは CI が動かないので、CI は待たない）（対象は PR の差分。レベルは `high`）。QA は「仕様どおりに動くか」、レビューは「コードとして正しいか・ルールを守っているか」を見る。どちらかで代えない。

- 指摘は GitHub に投稿しない（`--comment` を付けない）。結果は PR 本文の「コードレビュー」に書く
- `/code-review` が使えない環境では、Agent ツールで新しいサブエージェント（`general-purpose`）にレビューさせる。渡すのは PR の差分の範囲（`git diff <base>...HEAD`。`<base>` は `node scripts/resolve-base.ts` の出力）と `CLAUDE.md`・`.claude/rules/` を読むことだけにし、実装の説明や「ここは大丈夫」は渡さない。指摘は `important` / `nit` / `pre_existing` に分けて返させる
- 指摘の扱い
  - `important`（この PR が入れた・悪化させたバグ）: **必ず直す**。Step 4 と同じ原則（根本原因 → 再現するテストを先に書く → 直す → 学びを残す → Step 1 の検証 → QA を全項目流し直す）
  - `nit`: 直すか、直さない理由を PR 本文に書く
  - `pre_existing`（この PR より前からあるバグ）: この PR では直さない。別のタスクとして提案し（`spawn_task`）、PR 本文に 1 行残す
  - 指摘が誤りだと判断したら、直さずに理由を書く（指摘を鵜呑みにしない。コードと仕様で確かめる）
- 直したら push し、`/code-review` を流し直す。**`important` が 0 になるまで**繰り返す
- 止めどきは Step 4 と同じ（直すと別の指摘が出続けるときも、修正を重ねずにユーザーに相談する）
- PR 本文の「コードレビュー」には、何周目で `important` 0 になったか、直した指摘と直さなかった指摘（理由つき）を書く

## Step 8. PR 後

- CI の失敗・人のレビュー指摘でコードを直したら、Step 1 からやり直し、PR 本文のチェックリストを最新の結果で更新する。コードを変えたら Step 7 のレビューも流し直す
- Ready にした後に CI が落ちたときも、**ドラフトに戻さずに** Ready のまま直して push する（Ready の PR への push では CI が動く）

## Step 9. ローカルで最終検証して Ready にし、CI が通ったらユーザーに報告する

PR を作ったら、そこで終わりにしない。**CI がすべて成功し、チェックリストのローカルで実行する項目が NG 0・未確認 0 で、Step 7 の `important` が 0 になるまで**進める。

1. **ローカルで最終検証する**: ドラフトの PR では CI が動いていないので、Ready にする直前に `git fetch origin main` → `pnpm verify` → `pnpm mutation:diff` を実行し、どれも exit 0 であることを見る（Step 7 の後にコードを変えていなくても実行し直す）。落ちたら Step 8 で直す
   - PR の差分のミューテーションテストは CI では動かないので、ここが PR ごとの唯一のゲートになる。`mutation:diff` が「accepted, but detected now」と出しても、それが RuntimeError・Timeout（手元の遅さで時間切れになったもの）なら受け入れを外さない。外すのは、テストがそのミュータントを落とす（Killed）ことを確かめたときだけ（`docs/learnings/2026-12-04-accepted-mutant-detected-locally.md`。CI の速い環境では生き残り、隔週の全体実行まで気づけない）
2. **ローカルで実行する項目が NG 0 で、Step 7 の `important` が 0 で、1 が通ったら、ドラフトを外す**（`gh pr ready {pr}`。GraphQL が使えない Claude Code のクラウドのセッションでは、そのセッションのプロキシが用意する `gh api -X POST repos/{owner}/{repo}/pulls/{n}/ccr/ready_for_review`）。ここで初めて CI が動く
3. CI の結果は、PR の購読（`subscribe_pr_activity`）の通知か、`get_check_runs` / `gh pr checks {pr}` で待つ。実行中に「CI が通ったら言ってください」と止まらない
4. CI が失敗したら Step 8 で直し（Ready のまま）、通った時点で続ける
5. CI がすべて成功したら（積み上げの子 PR は、親が `main` にマージされるまで赤い stack-order を除いてすべて成功したら。報告にその旨を書く）、PR の URL・QA の結果・レビューの結果・`人が実行` の項目をユーザーに報告して終える。**`main` へのマージは人が行う**（Claude はマージしない）

## 積み上げ PR（stacked PR）

PR は機能単位ではなく「**検証できる 1 単位**」で切る。単位の基準は次の 3 つで、行数の上限は設けない。

1. その PR だけで lint・型・カバレッジ 100%・差分の生存ミュータント 0 を満たす（`pnpm verify` と `pnpm mutation:diff` が通る）
2. PR の目的が 1 つで説明できる
3. 振る舞い（画面・API）が変わるなら、その PR に QA の項目がある

親 PR の上に子 PR を積むときの決まり（仕様は `docs/specs/stacked-pr-workflow.md`）:

- **段数は最大 3 段**（`main` の上に最大 3 つ）。4 段目は作らず、先に下の PR のマージを待つ
- 子のブランチは親のブランチから作り、親を記録する: `git config branch.<子>.stackParent <親>`。以降、`pnpm mutation:diff`・レビューの差分・QA の `base_branch` は `node scripts/resolve-base.ts` が出す親を基準にする（親の変更を子の差分に混ぜない）。記録した親が見つからないと、`origin/main` に落とさず失敗する
- 子 PR の base は親のブランチにする（`main` にしない）。本文の冒頭に、親 PR へのリンクと「親がマージされるまでマージしない」と書く
- **子 PR でも QA（Step 2〜4）とコードレビュー（Step 7）を省略しない**。base が親でも、`/qa-plan`・`/qa-run`・`/code-review` はその PR の差分に対して毎回流す
- マージは**下から順**に人が行う（CI の `stack-order` が、base が `main` でない PR と、4 段目以降・循環した積み上げを落とす。親が `main` にマージされて base を付け替えるまで赤いのは想定どおり）。親より先に子を `main` へマージしない（base が親のブランチのまま `main` に入ると、親の変更が混ざる）

親が `main` にマージされたら、子を次の順で付け替える（自分の作業ブランチだけに行う。他人のブランチに履歴の書き換えをしない）。孫がいるときは、**下の段から順に**同じ手順を繰り返す。

1. **親のブランチが消える前に**、子が載っている親のコミットを控える: `old=$(git merge-base <子> origin/<親>)`（親は squash マージ後にブランチごと消されることが多い。控えるのは SHA なので、あとでブランチが無くても使える）。孫がいるなら、子の載せ直し前の先頭も控える: `old_child=$(git rev-parse <子>)`
2. `git fetch origin main`
3. 子を `main` の上に載せ直す: `git rebase --onto origin/main "$old" <子>`（squash マージだと親のコミットは `main` に別の SHA で入っているため、`--onto` で子の分だけを載せる）
4. PR の base を `main` に付け替える（base の指定は `origin/` を付けないブランチ名）: `gh api -X PATCH repos/{owner}/{repo}/pulls/{n} -f base=main`
5. `git push --force-with-lease`（`--force` は使わない）
6. `git config --unset branch.<子>.stackParent`（子の親の記録を消す）
7. 孫は、孫の親（`stackParent`）を子のまま変えずに、子の新しい履歴の上へ載せ直す: `git rebase --onto <子> "$old_child" <孫>` → `git push --force-with-lease`。孫の PR の base も子のブランチのまま
8. Step 1 の検証（`pnpm verify`）を、載せ直した PR ごとにやり直す。載せ直すと作業ツリーの指紋が変わり、古い検証結果は無効になる。QA も、載せ直しで衝突を直した場合は全項目を流し直す

## やってはいけないこと

- QA を実行せずに PR を作る
- NG を「既知の問題」として残したまま PR を作る（直すのが原則。直さないと決めるのはユーザー）
- テスト・lint・カバレッジ・mutator の設定を変えてゲートを通す
