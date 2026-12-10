# /create-pr を通さずに作った PR では、コードレビューが抜ける

## 起きたこと

- 2026-12-10 ミューテーションテストを外す PR（activeguild/chat-ar-generator#28）を、`/create-pr` を使わずに `gh api repos/.../pulls` で作った。`/code-review` は実行せず、実行してよいかをユーザーに尋ねて止まった。ユーザーから「PR を作ったら自動で code-review を行うように」と依頼された

## 原因

レビューの実行は `/create-pr` の Step 7 と CLAUDE.md の文書にしか書かれていなかった。スキルを通さずに PR を作ると Step 7 を読まないため、文書のルールが効かず、「外向きの操作の前に確かめる」という一般の判断のほうが優先された

## 学び

「PR を作ったら必ずやること」は、PR を作る手段（スキル・`gh`・GitHub MCP）に依らずに効く場所に置く。PR を作るコマンドの後に動く PostToolUse のフックで、`/code-review` の実行を促すようにした

## 昇格先

済: `.claude/hooks/review-after-pr.ts`
