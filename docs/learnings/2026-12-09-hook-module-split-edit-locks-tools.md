# フックが import するファイルを Edit で分けて書き換えると、途中の状態でフックが起動できずツールがすべて止まる

## 起きたこと

- 2026-12-09 保護フックの見直し（activeguild/chat-ar-generator#12）で、`.claude/hooks/protected-paths.ts` を 2 回の Edit に分けて書き換えた。1 回目の Edit で、まだ宣言していない定数を参照する形になり、フックが import の時点で ReferenceError を出して起動できず、fail-closed（exit 2）で Edit / Write / Bash がすべて止まった
- worktree で動かしたサブエージェントも、メインの作業ツリーのフックを読むので直せなかった。Monitor も同じフックを通るため使えなかった。新しいセッションに引き継いで入れ直した
- 同じ種類の 2 件目。1 件目: `2026-12-09-hook-import-rename-locks-tools.md`（export 名の変更で import が解決しなくなった）

## 原因

- PreToolUse のフックは、ツールを呼ぶたびに `protected-paths.ts` を読み込んで動く。ファイルを複数の Edit で書き換えると、Edit と Edit の間に「読み込めない途中の状態」ができ、その瞬間から次の Edit も含めて止まる
- `const` は宣言より前で参照すると、関数の中でも読み込み時の評価（配列の要素など）で ReferenceError になる

## 学び

- フックが読み込むファイルは、Edit を分けずに 1 回の Write で全文を書く。定数は使う前に宣言し、export 名は変えない
- 書いた直後に、何か 1 つ Bash（`git status --short` など）が通ることを確かめる。通らなければ、それ以上ツールは使えない前提で、引き継ぎに必要な情報を残す
- 別の worktree・サブエージェント・Monitor も同じフックを通るので、逃げ道にならない

## 昇格先

済: `.claude/rules/security.md`
