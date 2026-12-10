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
pnpm check                 # lint / typecheck / test:coverage / build
pnpm mutation:diff         # 生存ミュータント 1 件で失敗する
```

- 中身は `package.json` の `check` / `mutation:diff` を見る（ここに個別のコマンドを並べない）
- `pnpm check` は最初に落ちた段階で止まる。落ちたら、残りの段階（`pnpm typecheck` / `pnpm test:coverage` / `pnpm build`）も個別に流して、失敗を全部見てから直す
- 生存ミュータントが出たら `mutation-test-loop` スキルで潰す（テストを足す。等価なものだけ理由付きで accept）。スキルの `<base>` は、このリポジトリでは `origin/main`
- 設定ファイルを変えてゲートを通さない（カバレッジの除外、lint ルールの無効化、mutator の対象外の追加）

## 受入基準の確認

依頼・Issue の受入基準を1項目ずつ確認する:

- 各基準が実装されているか
- 頼まれていない変更が混ざっていないか

## レッドフラグ（出そうになったら検証が足りていない）

- 「おそらく通るはず」「さっき確認したので」「見た感じ大丈夫」
- 検証コマンドを実行せずに「完了です」

## チェックリスト

- [ ] 上のコマンドを**今**実行し、すべて exit 0 だった
- [ ] カバレッジ 100%、差分の生存ミュータント 0
- [ ] 受入基準を1項目ずつ確認し、すべて満たしている
- [ ] 頼まれていない変更が含まれていない
