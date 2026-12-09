# 保護対象の確認を Bash では出さない

- 状態: 確定
- 依頼: 2026-12-09・ユーザーの依頼
- 関連 PR: #12

## 背景・目的

`protect-config-files.ts` のフックは、Bash のコマンドに保護対象のパス（`scripts/`・`.claude/`・`package.json` など）が出てきて、読み取り専用と判定できないと確認を出していた。`node scripts/x.ts`・`git add .claude/...`・`pnpm exec vitest run scripts/...` のように、書き込まないコマンドにも確認が頻繁に出て作業が止まる。保護対象の変更は、最終的に人が PR に `harness-change-approved` ラベルを付けて承認するので、Bash のコマンドごとの確認は要らない。

> フック PreToolUse:Bash がコマンドの確認を求めています。が頻繁に表示されるが、harness-change-approved　を最終的に人間がつけるしようになっているので、個別にコマンドを確認する必要はないです

## 要件

- R1: `protect-config-files.ts` は Bash のコマンドに確認（`permissionDecision: ask`）を出さない。ただし R4 のパスを含むコマンドは除く
- R2: 保護対象のファイルを Edit / Write / MultiEdit / NotebookEdit で変更するときは、これまでどおり確認を出す。パスに `//`・`/./`・`x/..` を挟んでも同じファイルとして判定する
- R3: 保護対象への Bash の書き込みはローカルでは止めない。保護対象を含む PR は、CI の `protected-files` ジョブが `harness-change-approved` ラベルが付くまで落とす（既存の仕組みのまま）
- R4: `.claude` 配下の保護対象すべて（`.claude/settings.json`・`.claude/settings.local.json`・`.claude/hooks/`・`.claude/agents/`・`.claude/skills/`・`.claude/rules/`・`.claude/verification/` 配下）、どの階層の `CLAUDE.md`（`.claude/CLAUDE.md` を含む）と `.claude` そのものは、Bash のコマンドにそのパスが含まれるとき確認を出す。読むだけのコマンド（`cat` など）でも出す。これらは Bash で書き換えるとコミットしなくても今のセッションで効き、戻せば PR の差分にも出ない（`verification` は gitignore 済みでそもそも出ない）ため、CI のラベルでは承認しきれない。シェルが同じパスとして解釈する書き方（引用符（`$'…'`・`$"…"` を含む）・`$'\x73'` のような `$'…'` の中のエスケープ・バックスラッシュ・行継続を挟む、`//`・`/./`・`x/..`・末尾の `/.` を挟む）も検出する。`.claude` ディレクトリそのもの（`rm -rf .claude`・`mv .claude …`・`cd .claude`）と、`.claude/` の直後の段が glob（`*`・`?`・`[`、bash の extglob の `@`・`!`・`+`、zsh の `^`）で始まるもの（`rm -rf .claude/*`・`rm -rf .claude/!(x)`）も対象にする。短いオプションの直後に空白なしで続けたパス（`curl -o.claude/settings.json`・`git -C.claude`）も検出する。区切りの無い長いトークンや、文字に戻せない `$'…'` のエスケープ（`$'\U110000'`）を含むコマンドでも、フックは時間切れ・例外にならずに判定する
- R5: 保護対象の判定（Edit / Write の判定と、R4 の判定）は大文字・小文字を区別しない（macOS など、区別しないファイルシステムでは同じファイルを指す）。一覧を共有する CI の `protected-files` の判定も同じく区別しなくなる（CI はベースのブランチの判定を使うので、`main` にマージした後の PR から効く）

## 受入基準

- R1 正常: 【前提】保護フックが有効 【操作】Bash で `node scripts/rewrite.ts`・`git add scripts/check-protected-changes.ts`・`sed -i 's/a/b/' biome.json` を実行しようとする 【期待】保護フックは何も出さない
- R1 異常: 【前提】保護フックを Bash の入力で直接起動する 【操作】`{"tool_input":{"command":"sed -i s/a/b/ biome.json"}}` を渡す 【期待】stdout は空、exit 0
- R2 正常: 【前提】保護フックが有効 【操作】Edit で `biome.json` を変更しようとする 【期待】`permissionDecision: ask` と理由「品質ゲートの設定ファイルです…」が出る
- R2 異常: 【前提】保護フックが有効 【操作】Edit で `src/a.ts` を変更しようとする 【期待】何も出さない
- R3 正常: 【前提】PR の差分に `.claude/hooks/protect-config-files.ts` が含まれ、`harness-change-approved` ラベルが付いている 【操作】CI の `protected-files` ジョブが動く 【期待】成功する
- R3 異常: 【前提】同じ差分で、ラベルが付いていない 【操作】CI の `protected-files` ジョブが動く 【期待】失敗し、保護対象のファイル名を出す
- R4 正常: 【前提】保護フックが有効 【操作】Bash で `echo x >> .claude/verification/runs.jsonl`、`echo {} > .claude/settings.local.json` を実行しようとする 【期待】`permissionDecision: ask` が出る
- R4 異常: 【前提】保護フックが有効 【操作】Bash で `cat .claude/settings.local.json.bak`、`ls .claude/verificationx`、`pnpm verify` を実行しようとする 【期待】何も出さない（パスが一致しない・パスを含まない）
- R4 正常（フック・settings.json）: 【前提】保護フックが有効 【操作】Bash で `git add .claude/hooks/protect-config-files.ts`、`git checkout -- .claude/settings.json`、`node -e "import('./.claude/hooks/verification-record.ts')"` を実行しようとする 【期待】`permissionDecision: ask` が出る
- R4 正常（書き方の違い）: 【前提】保護フックが有効 【操作】Bash で `echo {} > .claude/'settings.local.json'`、`echo {} > .claude/settings\.local.json`、`echo x >> .claude//verification/runs.jsonl`、`echo x >> ./.claude/./verification/runs.jsonl` を実行しようとする 【期待】`permissionDecision: ask` が出る
- R4 異常（似た名前）: 【前提】保護フックが有効 【操作】Bash で `cat x.claude/hooks/a.ts`、`cat .claude/rulesx/a.md` を実行しようとする 【期待】何も出さない
- R4 正常（行継続・`$'…'`・`..`）: 【前提】保護フックが有効 【操作】Bash で `echo {} > .claude/sett\<改行>ings.json`、`echo {} > .claude/$'settings.json'`、`echo {} > .claude/rules/../settings.json` を実行しようとする 【期待】`permissionDecision: ask` が出る
- R4 正常（`.claude` そのもの）: 【前提】保護フックが有効 【操作】Bash で `rm -rf .claude`、`mv .claude /tmp/x` を実行しようとする 【期待】`permissionDecision: ask` が出る
- R4 正常（末尾の `/.`・`$'…'` の中のエスケープ・skills・agents・rules）: 【前提】保護フックが有効 【操作】Bash で `cd .claude/.`、`echo {} > .claude/$'\x73'ettings.json`、`cat .claude/rules/security.md`、`echo x > .claude/agents/qa-runner.md` を実行しようとする 【期待】`permissionDecision: ask` が出る
- R4 異常（`..` で外に出る）: 【前提】保護フックが有効 【操作】Bash で `cat .claude/hooks/../../src/a.md`、`ls .claudex` を実行しようとする 【期待】何も出さない
- R4 正常（`.claude/*`・短いオプション）: 【前提】保護フックが有効 【操作】Bash で `rm -rf .claude/*`、`curl -o.claude/settings.json http://example.com`、`git -C.claude status` を実行しようとする 【期待】`permissionDecision: ask` が出る
- R4 正常（CLAUDE.md・extglob）: 【前提】保護フックが有効 【操作】Bash で `echo x >> CLAUDE.md`、`sed -i s/a/b/ .claude/CLAUDE.md`、`rm -rf .claude/!(x)` を実行しようとする 【期待】`permissionDecision: ask` が出る
- R4 異常（名前の途中の glob・短いオプションでない）: 【前提】保護フックが有効 【操作】Bash で `ls .claude/h*`（決定事項 5）、`cat foo/-x.claude/settings.json` を実行しようとする 【期待】何も出さない
- R1・R4 異常（フックが止まらない）: 【前提】保護フックを Bash の入力で直接起動する 【操作】`echo AAAA…(200,000 字) ; rm -rf .claude` と、`echo $'\U00110000'` を渡す 【期待】前者は 1 秒未満で `permissionDecision: ask`、後者は stdout が空で exit 0
- R2 正常（表記の揺れ）: 【前提】保護フックが有効 【操作】Edit で `/repo/.claude//settings.json`、`/repo/.claude/rules/../settings.json` を変更しようとする 【期待】`permissionDecision: ask` が出る
- R5 正常: 【前提】保護フックが有効 【操作】Edit で `Biome.json`・`.CLAUDE/Settings.json` を変更しようとする／Bash で `echo {} > .claude/SETTINGS.local.json`・`echo x > .CLAUDE/hooks/a.ts` を実行しようとする 【期待】`permissionDecision: ask` が出る
- R5 異常: 【前提】保護フックが有効 【操作】Edit で `CLAUDE.md.bak`・`XCODEOWNERS` を変更しようとする 【期待】何も出さない（大文字・小文字を無視しても一致しない）

## やらないこと

- Edit / Write での確認（フックと `settings.json` の `ask` の `Edit(...)`）は外さない
- `settings.json` の `ask` の `sed -i` / `perl -i` / `tee` は外さない
- sandbox の設定（`denyWrite` の範囲や、実行環境の bubblewrap の導入）は変えない
- R4 で、パスを文字列に出さない書き方（名前の途中の glob・変数・ブレース展開で名前の途中を分ける）と、間接の経路（書き換えるスクリプトをファイルに書いてから実行する、`git apply`・`patch`・`git checkout <ブランチ>`・`git stash pop` で `.claude` 配下をまとめて変える）は検出しない（文字列の検査の限界として受け入れる）
- R4 で、次の書き方も検出しない（決定事項 22。文字列の検査の限界として受け入れる）: 短いオプションをまとめた後に続けたパス（`curl -so.claude/settings.json`・`tar -xzC.claude`）、`-`・`+`・`!` の直後に続けたパス（`${X:-.claude}`・`${X:+.claude}`・zsh の `>!.claude/settings.json`）、普通の引用符の中の `$'` の後ろにある `$'…'` のエスケープ（`echo 'a$' > .claude/$'\x73'ettings.json`）
- `CLAUDE.local.md`・`.claude/commands/`・`.mcp.json` を保護対象に足すことは、この仕様では扱わない（決定事項 23。別の PR で決める）
- `.claude/settings.local.json` を `.gitignore` に足すことはしない
- 破壊的コマンドのフック（`block-destructive-commands.ts`）・CI の `protected-files` ジョブは変えない

## 決定事項

| #   | 質問 | 回答 | 決めた人・日付 |
| --- | ---- | ---- | -------------- |
| 1   | 確認をどこまで外すか（Bash だけ / Edit・Write も / `sed -i` などの `ask` も） | Bash の確認だけ外す | ユーザー・2026-12-09 |
| 2   | Bash の判定のコード（`bashTouchesProtected`）を残すか | 消す（使われないコードを残さない。必要になれば git の履歴から戻せる） | Claude が決定（未使用コードはカバレッジ・ミューテーションの対象を無駄に増やす）・2026-12-09 |
| 3   | この環境では sandbox が動いておらず（bubblewrap が無い）、Bash の確認を外すと保護対象への Bash の書き込みをローカルで止めるものが無くなる。それでも外すか | 外す。保護対象の変更は CI の `protected-files` とラベルで人が承認する | ユーザー・2026-12-09 |
| 4   | CI で止められない `.claude/verification/` と `.claude/settings.local.json` への Bash の書き込みをどう扱うか | この 2 つだけ Bash でも確認を出す | ユーザー・2026-12-09 |
| 5   | R4 でパスを文字列に出さない書き方（glob・`cd`）まで検出するか | しない。検出の範囲を広げると誤検出が増え、頻繁な確認という元の問題に戻る | Claude が決定（依頼の目的は確認を減らすこと）・2026-12-09 |
| 6   | コードレビューの指摘: `.claude/hooks/` と `.claude/settings.json` も、Bash で書き換えるとコミットせずに今のセッションで効き、戻せば PR に出ない。Bash で確認を出す対象に入れるか | 入れる | ユーザー・2026-12-09 |
| 7   | 引用符・バックスラッシュ・`//`・`/./` を挟んだパスをどう扱うか | 判定の前にコマンドから引用符・バックスラッシュを除き、`//`・`/./` を `/` にまとめてから判定する | Claude が決定（シェルが同じパスとして解釈する書き方で、すり抜けを防ぐ）・2026-12-09 |
| 8   | 大文字・小文字を変えるだけで保護対象をすり抜けられる（macOS など）。この PR で直すか | 直す。保護対象の判定はすべて大文字・小文字を区別しない | ユーザーの依頼・2026-12-09 |
| 9   | QA の指摘: `$'…'`・`$"…"` の引用符と、`..` を挟んだパスもすり抜ける。検出するか | 両方とも検出する（`$` を除き、`x/..` をまとめてから判定する） | ユーザー・2026-12-09 |
| 10  | QA の指摘: `rm -rf .claude`・`mv .claude …` はフックと settings.json をまとめて無効にするが、確認が出ない。`.claude` そのものも R4 の対象にするか | 対象にする（`cd .claude`・`ls .claude` にも確認が出る） | ユーザー・2026-12-09 |
| 11  | QA の指摘: Edit / Write のパスに `//`・`/./`・`..` を挟むと確認が出ない。Edit 側も正規化するか | する | ユーザー・2026-12-09 |
| 12  | QA の指摘: 行継続（`\` と改行）でパスを分けるとすり抜ける | R4 の「バックスラッシュを挟む書き方」に当たるので直す | Claude が決定（仕様どおりにする修正）・2026-12-09 |
| 13  | コードレビューの指摘: 末尾の `/.`（`cd .claude/.`）と `$'…'` の中のエスケープ（`$'\x73'ettings.json`）でもすり抜ける | 両方とも検出する | Claude が決定（R4 どおりにする修正）・2026-12-09 |
| 14  | コードレビューの指摘: `.claude/skills/`・`.claude/agents/`・`.claude/rules/` も、Bash で書き換えるとコミットせずに次の呼び出しから効き、戻せば PR に出ない。Bash で確認を出す対象に入れるか | 入れる（`.claude` 配下の保護対象すべてを対象にする） | ユーザー・2026-12-09 |
| 15  | QA の指摘: 区切りの無い長いトークン（80,000 字）でフックが timeout の 5 秒を超え、`$'\U110000'` で例外を投げて Bash が止まる | 段に分けて 1 回で畳む正規化にし、0x10FFFF を超える値は文字に戻さず残す | Claude が決定（R1・R4 どおりにする修正）・2026-12-09 |
| 16  | QA の指摘: `rm -rf .claude/*` は hooks・settings.json・rules をまとめて消すが、確認が出ない | `.claude/` の直後の段が glob で始まるものも `.claude` そのものとして確認を出す（名前の途中の glob は決定事項 5 のとおり対象外） | ユーザー・2026-12-09 |
| 17  | QA の指摘: `curl -o.claude/settings.json`・`git -C.claude` のように、短いオプションの直後に続けたパスが検出されない | 検出する（`-` と英字 1 文字で始まるトークンは、その 2 文字を外した残りも判定する） | ユーザー・2026-12-09 |
| 18  | QA の指摘: スクリプトファイル経由・`git apply` などの間接の経路が、やらないことに書かれていない | やらないことに書く（決定事項 5 と同じ理由で検出しない） | Claude が決定（文書の補足）・2026-12-09 |
| 19  | QA の指摘: R5 の CI への効果は、CI がベースのブランチの判定を使うので、マージ後の PR から | R5 に書き足す | Claude が決定（文書の補足）・2026-12-09 |
| 20  | コードレビュー 3 周目の指摘: `CLAUDE.md` も Bash で書き換えるとコミットせずに効き、戻せば PR に出ない。`package.json`（`"type": "module"` でフックの読み込みが決まる）も含め、Bash で確認を出す対象に足すか | `CLAUDE.md`（どの階層も）だけ足す。`package.json` は `pnpm add` などで頻繁に触るので CI のラベルで承認する | ユーザー・2026-12-09 |
| 21  | コードレビュー 3 周目の指摘: bash の extglob（`.claude/!(x)`・`@(…)`・`+(…)`）と zsh の `^x` も `.claude` 配下をまとめて指す | 決定事項 16 と同じく `.claude` そのものとして確認を出す | Claude が決定（決定事項 16 と同じ扱い）・2026-12-09 |
| 22  | コードレビュー 4 周目の指摘: `curl -so.claude/…`・`${X:-.claude}`・`'a$'` の後ろの `$'\x73'` もすり抜ける。周ごとに別の書き方が見つかるので、方式を変える（`.claude`・`claude.md` を部分文字列で判定する）か、今回の 3 件だけ塞ぐか、止めるか | ここで止める。3 件はやらないことに書き、文字列の検査の限界として受け入れる（フックはセキュリティ境界ではない。security.md） | ユーザー・2026-12-09 |
| 23  | コードレビュー 4 周目の指摘（変更前からある穴）: `CLAUDE.local.md`・`.claude/commands/`・`.mcp.json` も Claude Code が読み込むが、保護対象に無い | 別の PR にする | ユーザー・2026-12-09 |

## 未決事項

なし

## 変更履歴

- 2026-12-09 作成
- 2026-12-09 コードレビューを受けて R4 の対象を広げ、R5 を追加（決定事項 6〜8）
- 2026-12-09 QA を受けて R2・R4 の表記の揺れと `.claude` そのものを足す（決定事項 9〜12）
- 2026-12-09 コードレビュー 2 周目を受けて R4 の対象を `.claude` 配下の保護対象すべてに広げ、末尾の `/.` と `$'…'` の中のエスケープを足す（決定事項 13・14）
- 2026-12-09 QA を受けて、長いトークン・文字に戻せないエスケープでフックが止まらないようにし、`.claude/*` と短いオプションの直後のパスを足す（決定事項 15〜19）
- 2026-12-09 コードレビュー 3 周目を受けて、R4 に CLAUDE.md と extglob を足す（決定事項 20・21）
- 2026-12-09 コードレビュー 4 周目を受けて、検出しない書き方と扱わないファイルをやらないことに足す（決定事項 22・23）
