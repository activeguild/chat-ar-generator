# 保護対象の確認を Bash では出さない

- 状態: 確定
- 依頼: 2026-12-09・ユーザーの依頼
- 関連 PR: #12

## 背景・目的

`protect-config-files.ts` のフックは、Bash のコマンドに保護対象のパス（`scripts/`・`.claude/`・`package.json` など）が出てきて、読み取り専用と判定できないと確認を出していた。`node scripts/x.ts`・`git add .claude/...`・`pnpm exec vitest run scripts/...` のように、書き込まないコマンドにも確認が頻繁に出て作業が止まる。保護対象の変更は、最終的に人が PR に `harness-change-approved` ラベルを付けて承認するので、Bash のコマンドごとの確認は要らない。

> フック PreToolUse:Bash がコマンドの確認を求めています。が頻繁に表示されるが、harness-change-approved　を最終的に人間がつけるしようになっているので、個別にコマンドを確認する必要はないです

## 要件

- R1: `protect-config-files.ts` は Bash のコマンドに確認（`permissionDecision: ask`）を出さない。ただし R4 のパスを含むコマンドは除く
- R2: 保護対象のファイルを Edit / Write / MultiEdit / NotebookEdit で変更するときは、これまでどおり確認を出す
- R3: 保護対象への Bash の書き込みはローカルでは止めない。保護対象を含む PR は、CI の `protected-files` ジョブが `harness-change-approved` ラベルが付くまで落とす（既存の仕組みのまま）
- R4: コミット前から効く保護対象（`.claude/hooks/` 配下・`.claude/settings.json`・`.claude/settings.local.json`・`.claude/verification/` 配下）は、Bash のコマンドにそのパスが含まれるとき確認を出す。読むだけのコマンド（`cat` など）でも出す。これらは Bash で書き換えるとコミットしなくても今のセッションで効き、戻せば PR の差分にも出ない（`verification` は gitignore 済みでそもそも出ない）ため、CI のラベルでは承認しきれない。シェルが同じパスとして解釈する書き方（引用符・バックスラッシュを挟む、`//`・`/./` を挟む）も検出する
- R5: 保護対象の判定（Edit / Write の判定と、R4 の判定）は大文字・小文字を区別しない（macOS など、区別しないファイルシステムでは同じファイルを指す）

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
- R4 異常（似た名前）: 【前提】保護フックが有効 【操作】Bash で `cat x.claude/hooks/a.ts`、`cat .claude/rules/security.md` を実行しようとする 【期待】何も出さない
- R5 正常: 【前提】保護フックが有効 【操作】Edit で `Biome.json`・`.CLAUDE/Settings.json` を変更しようとする／Bash で `echo {} > .claude/SETTINGS.local.json`・`echo x > .CLAUDE/hooks/a.ts` を実行しようとする 【期待】`permissionDecision: ask` が出る
- R5 異常: 【前提】保護フックが有効 【操作】Edit で `CLAUDE.md.bak`・`XCODEOWNERS` を変更しようとする 【期待】何も出さない（大文字・小文字を無視しても一致しない）

## やらないこと

- Edit / Write での確認（フックと `settings.json` の `ask` の `Edit(...)`）は外さない
- `settings.json` の `ask` の `sed -i` / `perl -i` / `tee` は外さない
- sandbox の設定（`denyWrite` の範囲や、実行環境の bubblewrap の導入）は変えない
- R4 で、パスを文字列に出さない書き方（glob・ブレース展開でパスを分ける・`cd .claude && ...`・変数）は検出しない（文字列の検査の限界として受け入れる）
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

## 未決事項

なし

## 変更履歴

- 2026-12-09 作成
- 2026-12-09 コードレビューを受けて R4 の対象を広げ、R5 を追加（決定事項 6〜8）
