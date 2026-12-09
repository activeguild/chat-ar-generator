# 「書き換えた瞬間に効くもの」を .claude 配下だけで数えると、CLAUDE.md と glob の書き方を見落とす

## 起きたこと

- 2026-12-09 保護フックの見直し（activeguild/chat-ar-generator#12）のコードレビュー 3 周目で、important が 2 件出た。(1) Bash で確認を出す対象を「`.claude` 配下の保護対象」で決めたため、同じく書き換えた瞬間に効く `CLAUDE.md`（`@` で rules を読み込む）が漏れていた。(2) `.claude/*` は対象にしたが、bash の extglob（`.claude/!(x)`）と zsh の `^x` は対象外だった
- 関連: `2026-12-09-harness-files-effective-before-commit.md`（「いつ効くか」で分ける、の学び）

## 原因

- (1) 「いつ効くか」で分けるという学びを、置き場所（`.claude` の下か）に置き換えて適用した。効くタイミングはファイルの役割で決まり、置き場所とは一致しない
- (2) glob の記号を `*`・`?`・`[` だけで考え、シェルの拡張（extglob・zsh）を数えていなかった

## 学び

- 保護対象の範囲を決めるときは、置き場所ではなく、Claude Code が読み込むファイル（settings・フック・CLAUDE.md・rules・skills・agents）を一覧にして 1 つずつ当てる
- 「ディレクトリ配下をまとめて指す書き方」は、POSIX の glob だけでなく bash の extglob と zsh の拡張も数える

## 昇格先

済: `.claude/hooks/protected-paths.ts`
