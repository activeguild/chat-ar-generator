# セキュリティルール

- 秘密情報（`ANTHROPIC_API_KEY` など）はコード・`next.config.ts`・ドキュメント・テスト・PR に書かない。アプリの秘密情報は `.env.local`、CI で必要になったら GitHub の Secrets で扱う
- `NEXT_PUBLIC_` の付いた環境変数と `next.config.ts` の `env` は画面のバンドルに埋め込まれる。公開してよい値だけにする
- ローカル用の秘密情報は `.env.local`（gitignore 済み）に置く。Anthropic API はサーバー側（Route Handler）からだけ呼び、キーを画面に渡さない
- DB を導入したら、SQL はプレースホルダのみにし、値を文字列として埋め込まない（導入時に lint で検査できるようにする。`.claude/rules/api.md`）
- ユーザー入力は API の境界で検証する。画面側の検証だけに頼らない（API は直接叩ける）
- 認証・認可が必要な API は、ルートごとに確認する。画面でボタンを隠しただけでは防げない。「本人か」は ID で判定する（表示名・メールの一致では判定しない）
- 他人のデータを ID 指定で読めない・書けないことを、テストで固定する
- `dangerouslySetInnerHTML`、`eval`、`new Function` は lint が落とす。秘密情報のコミットは gitleaks が落とす
- エラーレスポンスに内部情報（例外メッセージ・SQL・スタック）を含めない。「存在しない」と「権限がない」でレスポンスの差から存在を推測できないようにする
- ストレージのオブジェクトを公開するときは、公開してよいものだけを別のプレフィックス・バケットに置く
- 依存を追加するときは、用途・メンテナンス状況・既存の依存で代替できないかを確認し、PR に理由を書く
- CI のセキュリティチェック（`pnpm audit` / gitleaks / Semgrep）の指摘は、無効化ではなく修正で解消する。誤検知で抑止するときは、その行に理由を書く
- エラー監視などの外部サービスを入れるときは、SDK の既定（多くは「収集する」）のまま使わない。送る前に個人情報（氏名・メールアドレス・入力内容）を除く設定を 1 か所にまとめ、テストで固定する

## Claude Code のハーネスの保護（多層防御）

- フック（`.claude/hooks/`）は文字列の検査で、**セキュリティ境界ではない**。破壊的コマンドを完全には検出できない。境界は次の層で作る
  1. `.claude/settings.json` の `permissions`（`deny` / `ask`。`allow` は QA の実行（`/qa-run`）に要る数件だけで、`*` で範囲を広げない。固定は `settings.test.ts`）と `sandbox`（Bash の書き込み先・ネットワークの制限。実行環境（Linux では bubblewrap）が無いと効かない）。`.claude/hooks/settings.test.ts` が、これらが無効化されていないことを固定する
  2. フック: `protect-config-files.ts`（保護対象の Edit / Write は確認を挟む。Bash は、`.claude` 配下の保護対象（フック・`settings.json`・`settings.local.json`・skills・agents・rules・検証の記録）・`CLAUDE.md`・`.claude` そのもののパスを含むときだけ確認する（引用符・`$'…'` の中のエスケープ・行継続・`//`・`..`・末尾の `/.` を挟んだ書き方、`.claude/*`、短いオプションの直後に続けたパスと、大文字・小文字の違いも同じパスとして見る）。それ以外の保護対象への Bash の書き込みはローカルでは止めず、CI の `protected-files` で人が承認する。一覧は `protected-paths.ts` だけで管理）、`block-destructive-commands.ts`（破壊的コマンドの停止）、`require-verification.ts`（検証の実行記録が無いまま終えるのを止める）
  3. CI の `protected-files` ジョブ（保護対象の差分は人がラベルで承認するまで落とす）、ブランチ保護、CODEOWNERS
- 保護対象の設定を変える必要があるときは、確認を人に求めて承認を得てから変える。承認を取れないときは変えずに報告する
- フックが動かないときの扱い: Bash のフックは exit 2 で Bash を止める（危険な操作を通さない）。Stop のフックは終われなくならないよう、node が起動できない場合だけ止めずに警告し、判定できなかった場合は【Stop フック障害】として 1 回止める
- 検証の実行記録（`.claude/verification/`）は同じ権限のファイルで偽造できる。最終的な根拠は CI
- フック本体とフックが import するファイル（`protected-paths.ts`・`tool-input.ts` など）は、どの瞬間も読み込める状態を保つ。壊れるとフックが exit 2 で Edit / Write / Bash をすべて止め、それを直す操作も止まる（クラウドのセッションでは人も直せない）。編集は Edit を分けずにファイルごとに 1 回の Write で全文を書き（定数は使う前に宣言し、export 名は変えない。変えるときは別名を残す手順を踏む）、書いた直後に Bash が通ることを確かめる

