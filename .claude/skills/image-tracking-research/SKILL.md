---
name: image-tracking-research
description: 毎週の定期タスクから実行する。世の中で運用された画像トラッキングの AR の事例を最大 5 件集め、docs/research/image-tracking-cases.md に足す PR を 1 つ作る。仕様は docs/specs/image-tracking-research.md。
user-invocable: true
---

# image-tracking-research

画像トラッキングの AR の事例を集めて事例集（`docs/research/image-tracking-cases.md`）に足す、毎週の手順。仕様は `docs/specs/image-tracking-research.md`（以下「仕様」）。**仕様の要件 R1〜R11 と決定事項に従う**。

このスキルは人のいない定期タスクから動く。**人に質問しない**（`AskUserQuestion` を使わない）。迷ったことは PR の本文の「確認してほしいこと」に書く（仕様の R10）。`CLAUDE.md` の禁止事項はそのまま守る（`main` にマージしない、ゲートを緩めない）。

最後の返答（定期タスクの通知に載る）は日本語で、何をしたか（PR の URL と足した件数、または「何もしなかった」とその理由）を 3 行ほどで書く。

一覧の `gh api` は 1 ページ 100 件まで。結果が 100 件あったら `page=2`、`page=3`…と、空になるまで読む（`--paginate` は黙って 1 ページで止まることがある）。

## 1. 始める前に

1. リポジトリ `activeguild/chat-ar-generator` が無ければ、`add_repo`（push の権限）で足して clone する
2. `git fetch origin main` し、`origin/main` から作業ブランチ（このセッションに指定されたブランチ）を作る
3. 開いている PR のうち、タイトルが「【画像トラッキング事例】」で始まるものがあれば**ここで終える**（仕様の R7）
   ```bash
   gh api 'repos/activeguild/chat-ar-generator/pulls?state=open&per_page=100&page=1' --jq '.[] | select(.title | startswith("【画像トラッキング事例】")) | .html_url'
   ```
4. 取り込まずに閉じた「【画像トラッキング事例】」の PR を集め、その差分に入っていた事例（事例名・出典の URL）を「足さないもの」として控える（仕様の R8）
   ```bash
   gh api 'repos/activeguild/chat-ar-generator/pulls?state=closed&per_page=100&page=1' --jq '.[] | select(.merged_at == null) | select(.title | startswith("【画像トラッキング事例】")) | .number'
   gh api 'repos/activeguild/chat-ar-generator/pulls/{番号}' -H 'Accept: application/vnd.github.diff'
   ```
5. `docs/research/image-tracking-cases.md` を読み、いまある事例（会社・事例名・出典の URL）を把握する

## 2. 事例を探す

`WebSearch`（日本語と英語）で探す。例:「画像認識 AR ポスター 事例」「AR マーカー 商品パッケージ キャンペーン」「WebAR 画像トラッキング 事例」「image tracking WebAR campaign」「AR packaging experience brand」。出典のページを読んで中身を確かめる（検索結果の抜粋だけで決めない）。

足すのは次をすべて満たすものだけ（仕様の R2・R4）。

- 実際に運用された（公式の発表・事例紹介・報道など、出典の URL がある）
- 画像トラッキング（印刷物・商品・看板などの画像にかざす型）。360 度・平面検出・顔のフィルター・QR コードを読むだけのものは対象外
- 運用した会社・ブランド・施設の名前が分かる
- 事例集にまだ無い（会社と事例名が同じ、または出典の URL が同じものが無い）、かつ 1 の 4 の「足さないもの」でない

**事例をでっち上げない**。出典を読めなかった事例は使わない。最大 5 件。いろいろな型（目的・かざす対象・表示するもの）が混ざるように選ぶ。

足す事例が無ければ、**PR を作らずに終える**（仕様の R9）。

## 3. 事例集に足す

`docs/research/image-tracking-cases.md` の「## 事例」の末尾に、コメントにある形で 1 件ずつ足す（仕様の R3）。書けない項目は「不明」と書き、推測で埋めない。

「## 型のまとめ」の表を更新する（仕様の R5）。型は「目的 / かざす対象 / 表示するもの」の組み合わせ（例: 「商品の紹介 / 商品パッケージ / 3D モデル」）。同じ型があれば事例の数と事例名を足し、無ければ行を足す。

## 4. PR を作る（仕様の R6）

1. `verify-completion` スキルのコマンド（`pnpm lint`・`pnpm typecheck`・`pnpm test:coverage`・`pnpm build`）をすべて実行し、通ることを確かめる
2. 1 回の実行の変更は 1 つの PR にまとめる（コードレビューで直した分は、同じ PR に新しいコミットで足す。履歴を書き換えない）。push し、`main` 向けのドラフト PR を作る。タイトルは「【画像トラッキング事例】{日付} の事例 {件数} 件」。本文は `.github/pull_request_template.md` の見出しに沿って書く
   - やったこと: 足した事例の一覧（事例名・会社・出典の URL）
   - 仕様書: `docs/specs/image-tracking-research.md`
   - レビューしてほしいポイント / 不安な箇所: 「確認してほしいこと」（画像トラッキングか分かりにくかった事例など）
   - QA チェックリスト: 「Tier none: 事例集（文書）だけの変更で、アプリの挙動は変わらない」
3. `/code-review` を実行し、重大な指摘（`important`）が 0 になるまで直す
4. CI の結果を待つ。`subscribe_pr_activity` で PR を見守り、CI の結果の知らせを待つ（使えなければ `gh api 'repos/activeguild/chat-ar-generator/commits/{head の SHA}/check-runs'` で、すべて `completed` になるまで数分おきに見る）。CI が落ちたら根本原因を直して push し直す。**CI の結果を見ずに終えない**（ドラフトのまま残すと、次の週から 1 の 3 で毎回止まる）
5. CI が通り、重大な指摘が 0 になったら、ドラフトを外す（このクラウドのセッションでは `gh api -X POST repos/activeguild/chat-ar-generator/pulls/{番号}/ccr/ready_for_review`。使えない環境では `gh pr ready {番号}`）。`main` への取り込みは人が行う。外せなかったときは、最後の返答にそのことと理由を書く
