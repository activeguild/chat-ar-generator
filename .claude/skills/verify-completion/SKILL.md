---
name: verify-completion
description: Use when about to claim work is complete, before committing or creating PRs. 完了報告の前に、テスト・リンター・ミューテーションテストを実行して新鮮な証拠を確認する。
user-invocable: false
allowed-tools: Read Grep Glob Bash
---

# 完了前検証

## Iron Law

```
NO COMPLETION CLAIMS WITHOUT FRESH VERIFICATION EVIDENCE
```

「完了しました」と言う前に、**このセッションの中で、最後の変更より後に**以下を実行して結果を確認する。
過去の実行結果や「おそらく通る」は証拠にならない。

## 検証ゲート

```
1. RUN:    下のコマンドを全部実行する
2. READ:   出力を最後まで読み、exit code・失敗数を確認する
3. VERIFY: 出力が「完了」を裏付けるか
           - NO  → 実際の状態を証拠と一緒に報告する（直せるものは直して 1 に戻る）
           - YES → 証拠と一緒に完了を報告する
```

## 実行するコマンド

```bash
git fetch origin main      # mutation:diff の基準（PR の向き先）を最新にする
pnpm verify                # lint / typecheck / test:coverage / build を 1 つずつ実行し、終了コードと作業ツリーの指紋を記録する
pnpm mutation:diff         # 生存ミュータント 1 件で失敗する
```

- 検証は **`pnpm verify`** で実行する。実行結果（終了コード・時刻・作業ツリーの指紋）が `.claude/verification/runs.jsonl` に残り、Stop フックはこの記録だけを根拠にする。`pnpm check` や `pnpm lint` を直接実行しても記録されず、完了前検証は「未実行」のまま止まる
- 1 つが失敗しても残りを実行する（失敗を全部見てから直す）。個別に流すときは `pnpm verify lint` のように指定する
- 記録は最後の変更より後のものだけが有効。検証の後に 1 バイトでも変えたら（仕様書・学びの Markdown を含む）、`pnpm verify` をやり直す
- サブエージェントの「検証しました」は証拠にならない（`.claude/rules/subagent-report.md`）。親が `pnpm verify` を実行する
- 中身は `package.json` の `check` / `mutation:diff` を見る（ここに個別のコマンドを並べない）
- 生存ミュータントが出たら `mutation-test-loop` スキルで潰す（テストを足す。等価なものだけ理由付きで accept）。スキルの `<base>` は、このリポジトリでは `node scripts/resolve-base.ts` の出力（積み上げの子 PR なら親のブランチ、そうでなければ `origin/main`）
- 設定ファイルを変えてゲートを通さない（カバレッジの除外、lint ルールの無効化、mutator の対象外の追加）

## 受入基準の確認

依頼・Issue の受入基準を1項目ずつ確認する:

- 各基準が実装されているか
- 頼まれていない変更が混ざっていないか

## レッドフラグ（出そうになったら検証が足りていない）

- 「おそらく通るはず」「さっき確認したので」「見た感じ大丈夫」
- 検証コマンドを実行せずに「完了です」

## チェックリスト

- [ ] `pnpm verify` を**今**実行し、すべて passed（exit 0）だった。他のコマンドも exit 0 だった
- [ ] カバレッジ 100%、差分の生存ミュータント 0
- [ ] 受入基準を1項目ずつ確認し、すべて満たしている
- [ ] 頼まれていない変更が含まれていない
