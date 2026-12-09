# フックが import するモジュールの export 名を変えると、フック自身が起動に失敗してツールがすべて止まる

## 起きたこと

- 2026-12-09 保護フックの見直し（activeguild/chat-ar-generator#12）で、`.claude/hooks/protected-paths.ts` の export 名を `isLocalOnlyProtectedPath` から `isBashGuardedPath` に変えた。`protect-config-files.ts` はまだ古い名前を import していたため、次の Edit / Write / Bash から保護フックが起動に失敗し、fail-closed（exit 2）ですべて止まった
- クラウドのセッションでは、ユーザーが `!` でコマンドを直接実行して直す手段が無く、セッション内では自力で復旧できなかった。未コミットの変更を引き継ぎのメッセージに全文で載せて、新しいセッションで入れ直した。関連: `2026-12-08-hook-string-matching-false-positives.md`

## 原因

- PreToolUse のフックは、Edit / Write / Bash のたびに `protected-paths.ts` を import して動く。動かないときは危険な操作を通さないよう exit 2 で止める設計なので、import が解決できない状態が一瞬でもあると、それを直すための Edit・Bash も止まる
- 2 つのファイルを順に書き換える間に、「import する側が要求する名前を、される側が export していない」状態ができた

## 学び

- フックが import するモジュールの export 名を変えるときは、どの時点でも import が解決するように順序を組む。新しい名前を足して古い名前を一時的な別名で残す → import する側を新しい名前に直す → 別名を消す、の 3 手に分け、各手のあとで何か 1 つ Bash が通ることを確かめる
- クラウドのセッションでは、フックが壊れると人の手でも直せない。フック本体・フックが import するモジュールを触る前に、変更内容を復元できる形（コミット、または全文）で残しておく

## 昇格先

検討中: 1 件目。フックの起動失敗を編集前に検出する仕組み（フック関連ファイルの Edit 前に import を試すなど）は、フック自身が壊れると動かないので形が定まらない。2 件目が出たら `.claude/rules/security.md` に手順を書くか検討する
