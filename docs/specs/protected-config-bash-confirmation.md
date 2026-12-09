# 保護対象の確認を Bash では出さない

- 状態: 確定
- 依頼: 2026-12-09・ユーザーの依頼
- 関連 PR: （PR 作成後に記入）

## 背景・目的

`protect-config-files.ts` のフックは、Bash のコマンドに保護対象のパス（`scripts/`・`.claude/`・`package.json` など）が出てきて、読み取り専用と判定できないと確認を出していた。`node scripts/x.ts`・`git add .claude/...`・`pnpm exec vitest run scripts/...` のように、書き込まないコマンドにも確認が頻繁に出て作業が止まる。保護対象の変更は、最終的に人が PR に `harness-change-approved` ラベルを付けて承認するので、Bash のコマンドごとの確認は要らない。

> フック PreToolUse:Bash がコマンドの確認を求めています。が頻繁に表示されるが、harness-change-approved　を最終的に人間がつけるしようになっているので、個別にコマンドを確認する必要はないです

## 要件

- R1: `protect-config-files.ts` は Bash のコマンドに確認（`permissionDecision: ask`）を出さない。ただし R4 のパスを含むコマンドは除く
- R2: 保護対象のファイルを Edit / Write / MultiEdit / NotebookEdit で変更するときは、これまでどおり確認を出す
- R3: 保護対象への Bash の書き込みはローカルでは止めない。保護対象を含む PR は、CI の `protected-files` ジョブが `harness-change-approved` ラベルが付くまで落とす（既存の仕組みのまま）
- R4: CI で承認できない保護対象（gitignore 済みで PR の差分に出ない `.claude/verification/` 配下と、コミットしなくてもローカルで効く `.claude/settings.local.json`）は、Bash のコマンドにそのパスが含まれるとき確認を出す。読むだけのコマンド（`cat` など）でも出す

## 受入基準

- R1 正常: 【前提】保護フックが有効 【操作】Bash で `node scripts/rewrite.ts`・`git add .claude/hooks/protect-config-files.ts`・`sed -i 's/a/b/' biome.json` を実行しようとする 【期待】保護フックは何も出さない
- R1 異常: 【前提】保護フックを Bash の入力で直接起動する 【操作】`{"tool_input":{"command":"sed -i s/a/b/ biome.json"}}` を渡す 【期待】stdout は空、exit 0
- R2 正常: 【前提】保護フックが有効 【操作】Edit で `biome.json` を変更しようとする 【期待】`permissionDecision: ask` と理由「品質ゲートの設定ファイルです…」が出る
- R2 異常: 【前提】保護フックが有効 【操作】Edit で `src/a.ts` を変更しようとする 【期待】何も出さない
- R3 正常: 【前提】PR の差分に `.claude/hooks/protect-config-files.ts` が含まれ、`harness-change-approved` ラベルが付いている 【操作】CI の `protected-files` ジョブが動く 【期待】成功する
- R3 異常: 【前提】同じ差分で、ラベルが付いていない 【操作】CI の `protected-files` ジョブが動く 【期待】失敗し、保護対象のファイル名を出す
- R4 正常: 【前提】保護フックが有効 【操作】Bash で `echo x >> .claude/verification/runs.jsonl`、`echo {} > .claude/settings.local.json` を実行しようとする 【期待】`permissionDecision: ask` が出る
- R4 異常: 【前提】保護フックが有効 【操作】Bash で `cat .claude/settings.local.json.bak`、`ls .claude/verificationx`、`pnpm verify` を実行しようとする 【期待】何も出さない（パスが一致しない・パスを含まない）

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

## 未決事項

なし

## 変更履歴

- 2026-12-09 作成
