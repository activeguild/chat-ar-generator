# フックと settings.json は、Bash で書き換えるとコミットしなくても今のセッションで効く

## 起きたこと

- 2026-12-09 保護対象への Bash の確認を減らす変更（activeguild/chat-ar-generator#12）のコードレビュー（high）で、`important` の指摘を受けた。Bash の確認を `.claude/verification/` と `.claude/settings.local.json` だけに絞ったが、`.claude/hooks/` と `.claude/settings.json` も Bash で書き換えるとその場で効き、戻せば PR の差分に出ず、CI の `protected-files` でも気づけない
- ユーザーの決定で、この 2 つも Bash で確認を出す対象に入れた。関連: `2026-12-09-sandbox-not-enforced-without-bwrap.md`

## 原因

- 「CI で承認できるか」を「PR の差分に出るか」だけで判断していた。ハーネスの設定はコミットを待たずに読み込まれるので、差分に出る前に効き目が出る。書き換えて操作したあとに戻すと、痕跡が残らない

## 学び

- 保護対象を「CI で承認すればよいもの」と「ローカルで止める必要があるもの」に分けるときは、そのファイルが**いつ効くか**（コミット後か、書き換えた瞬間か）で分ける。ハーネス自身（フック・settings.json・settings.local.json・skills・agents・rules・CLAUDE.md・検証の記録。一覧は `protected-paths.ts` の `isBashGuardedPath`）は書き換えた瞬間に効く
- 文字列でパスを判定するなら、シェルが同じパスとして解釈する書き方（引用符・バックスラッシュ・`//`・`/./`）と、大文字・小文字を区別しないファイルシステムを考える

## 昇格先

済: `.claude/hooks/protected-paths.ts`
