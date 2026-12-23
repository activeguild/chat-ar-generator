---
name: preset-research
description: 毎週の定期タスクから実行する。世の中で運用された 360 度 AR の事例を調べ、新しい型をプリセットとして足す PR を作る。足りないオブジェクト・演出は「【プリセット候補】」の課題にし、課題が完了で閉じられたら次の回で足す。仕様は docs/specs/preset-research.md。
user-invocable: true
---

# preset-research

360 度 AR の事例を調べてプリセット（`src/lib/ar360/presets.ts`）を足す、毎週の手順。仕様は `docs/specs/preset-research.md`（以下「仕様」）。**仕様の要件 R1〜R12 と決定事項に従う**。

このスキルは人のいない定期タスクから動く。**人に質問しない**（`AskUserQuestion` を使わない）。仕様で決まらないことは推測で確定させず、PR の本文の「確認してほしいこと」に書く（仕様の R8）。`CLAUDE.md` の開発の流れ・IRON LAWS・禁止事項はそのまま守る（`main` にマージしない、テストを先に書く、ゲートを緩めない）。

最後の返答（定期タスクの通知に載る）は日本語で、何をしたか（PR・課題の URL、または「何もしなかった」とその理由）を 3 行ほどで書く。

## 1. 始める前に

一覧の `gh api` は 1 ページ 100 件まで。結果が 100 件あったら `page=2`、`page=3`…と、空になるまで読む（`--paginate` は黙って 1 ページで止まることがある）。

1. リポジトリ `activeguild/chat-ar-generator` が無ければ、`add_repo`（push の権限）で足して clone する
2. `git fetch origin main` し、`origin/main` から作業ブランチ（このセッションに指定されたブランチ）を作る
3. 開いている PR のうち、タイトルが「【プリセット調査】」で始まるものを探す。あれば**ここで終える**（仕様の R9）
   ```bash
   gh api 'repos/activeguild/chat-ar-generator/pulls?state=open&per_page=100&page=1' --jq '.[] | select(.title | startswith("【プリセット調査】")) | .html_url'
   ```
4. 人が取り込まずに閉じた「【プリセット調査】」の PR と、「対応しない」で閉じた「【プリセット候補】」の課題を集め、その中のプリセット（id・元にした事例）を「出さないもの」として控える（仕様の R13。以降の手順で同じものを足さない・課題にしない）
   ```bash
   gh api 'repos/activeguild/chat-ar-generator/pulls?state=closed&per_page=100&page=1' --jq '.[] | select(.merged_at == null) | select(.title | startswith("【プリセット調査】")) | [.number, .title] | @tsv'
   ```
5. `src/lib/ar360/presets.ts`・`src/lib/ar360/config.ts`（`OBJECT_SHAPES`・`AMBIENT_TYPES`・`features`・`ui` のスキーマ）・`docs/specs/ar360-chat-generator.md` の R24・R25 を読み、いまのプリセットと部品を把握する

## 2. 閉じられた候補の課題を拾う（仕様の R6）

タイトルが「【プリセット候補】」で始まる、閉じた課題を探す。

```bash
gh api 'repos/activeguild/chat-ar-generator/issues?state=closed&per_page=100&page=1' --jq '.[] | select(.pull_request == null) | select(.title | startswith("【プリセット候補】")) | [.number, .state_reason, .title] | @tsv'
```

次の 3 つを**すべて**満たす課題だけを、足すプリセットにする（新しい事例より先。合わせて最大 2 つ）。

- `state_reason` が `completed`（`not_planned` は足さない）
- 課題の「プリセットの案」の id が、`PRESET_IDS` にまだ無い
- 課題の「足りないもの」が、`main` のコードに入っている（形なら `OBJECT_SHAPES`、演出なら `AMBIENT_TYPES` など）

## 3. 事例を調べる

`WebSearch`（日本語と英語）で、世の中で運用された 360 度 AR の事例を探す。例:「WebAR 360度 キャンペーン 事例」「360 AR experience brand campaign」「WebAR 見回す 観光」「AR スタンプラリー 事例」。出典のページを読んで中身を確かめる（検索結果の抜粋だけで決めない）。

使う事例は次をすべて満たすものだけ（仕様の R2）。

- 実際に運用された（公式の発表・事例紹介・報道など、出典の URL がある）
- 見回す型の 360 度 AR（画像トラッキング・平面検出・顔のフィルターは対象外）
- 運用した会社・ブランド・施設の名前が分かる

**事例をでっち上げない**。出典を読めなかった事例は使わない。

## 4. 型を見分ける（仕様の R3・決定 13）

事例ごとに、いまのプリセットと**初期値**（機能・並べ方の型・体験中の画面・周囲の演出）を見比べる。1 の 4 で控えた「出さないもの」と同じ事例・プリセットは使わない。

| 見比べた結果                                         | すること                                                    |
| ---------------------------------------------------- | ----------------------------------------------------------- |
| 初期値がいまのプリセットのどれかと同じ               | そのプリセットの `examples` に事例を追記する（PR に入れる。合う目的が違えば PR の「確認してほしいこと」に書く） |
| 初期値が新しく、いまの部品だけで作れる                 | 新しいプリセットにする（5 へ）                              |
| 初期値が新しいが、要るもの（形・演出・機能・画面の部品）が無い | プリセットは足さず、課題にする（6 へ）                  |

新しいプリセットは、課題から拾ったもの（2）と合わせて**最大 2 つ**。超えた分は今回は足さない（次の週以降に見つかれば足す）。

足すものが何も無ければ（プリセットも追記も課題も無い）、**PR も課題も作らずに終える**（仕様の R10）。

## 5. プリセットを足す

`CLAUDE.md` の開発の流れのとおり、テストを先に書く。

| 触る場所 | 内容 |
| -------- | ---- |
| `src/lib/ar360/presets.test.ts` | 名前の一覧のテスト（`プリセットを設定の値と同じ順で持つ`）に足す。新しいプリセットの初期値のテスト（「宝探し: …」と同じ形）を足す |
| `src/lib/ar360/config.ts` | `PRESET_IDS` の末尾に id を足す（英小文字始まりの camelCase） |
| `src/lib/ar360/presets.ts` | `PRESETS` の末尾に足す。`label`（短い日本語）・`purpose`・`examples`（運用した会社・施設名と事例の名前。URL は書かない）・`features`・`layout`・`ui`・必要なら `note` |
| `public/presets/<id>.jpg` | チャットで型を選ぶときの見本の画像。作り方は `docs/specs/preset-choice-samples.md` の「見本の画像の作り方」。無いとテスト（`src/lib/ar/presetSamples.test.ts`）が落ちる |
| `docs/specs/ar360-chat-generator.md` | R24 のプリセットの一覧、受入基準（R24 正常に 1 行）、決定事項に 1 行（回答の末尾に「Claude が決定（定期調査。preset-research.md による）」）、変更履歴 |

- 初期値がほかのプリセットとまったく同じなら、テスト（`どの 2 つのプリセットも…`）が落ちる。そのときは新しい型ではない（4 に戻って追記にする）
- 体験中の画面の初期値は、選んだ機能で出せる部品だけにする（ar360 の決定 128）
- 季節などで初期値を変えたいときは `note` に Claude への指示として書く（「季節の風景」の `note` が例）
- 追記だけのときは `examples` と仕様書の変更履歴だけを変える

## 6. 足りないものを課題にする（仕様の R5）

開いている課題に同じものが足りない課題があれば、そこにコメントで事例を書き足す（新しく作らない）。

```bash
gh api 'repos/activeguild/chat-ar-generator/issues?state=open&per_page=100&page=1' --jq '.[] | select(.pull_request == null) | select(.title | startswith("【プリセット候補】")) | [.number, .title] | @tsv'
```

無ければ作る。タイトルは「【プリセット候補】{足りないもの}が要る（{プリセット名の案}）」。本文は次の形（日本語）。

```markdown
## 足りないもの

{例: オブジェクトの形「風船」}

## 使う事例

- {運用した会社・施設}の{事例の名前}（{出典の URL}）: {どんな 360 度 AR か}

## プリセットの案

- id: {balloonParty など}
- 名前: {…}
- 合う目的: {…}
- 元にした事例: {…}
- 初期値: features {…} / layout.type {…} / ui {…}
- Claude に伝えること: {あれば}

## 足すときに触る場所

{下の表から当てはまる行}

## この課題を閉じたら

「完了」で閉じると、次の週の定期タスク（preset-research）が、この案からプリセットを足す PR を作ります。プリセットにしないときは「対応しない」で閉じてください。
```

足すときに触る場所（課題に写す）:

| 足りないもの | 触る場所 |
| ------------ | -------- |
| オブジェクトの形 | `src/lib/ar360/config.ts` の `OBJECT_SHAPES`、`runtime/ar360.js`・`runtime/scene-editor.js`・`runtime/image-tracking.js` の形を作る関数（板を押し出す平たい形は `runtime/shapes.js` の `FLAT_SHAPES` と輪郭にも）、`src/components/SceneHierarchy/SceneHierarchy.tsx` の形の名前、それぞれのテスト。既存の形（`tetrahedron` など）を grep して同じ場所に足す |
| 周囲の演出の種類 | `src/lib/ar360/config.ts` の `AMBIENT_TYPES`、`src/lib/ar360/presets.ts` の `AMBIENT_DEFAULT_COLORS`、`runtime/ambient.js`、`src/components/SceneInspector/SceneInspector.tsx` の選択肢、`src/lib/chat/tools.ts` の説明。既存の種類（`petals` など）を grep して同じ場所に足す |
| 機能・体験中の画面の部品 | 新しい仕組みなので `/spec` で仕様を決めてから足す（`docs/specs/ar360-chat-generator.md`） |

足すかどうか・どう足すかは人が決める。定期タスクは足りないものを自分で作らない。

## 7. PR を作る（仕様の R7・R8）

プリセットか追記があるときだけ。`/create-pr` の流れ（検証・コードレビュー・QA・CI）をそのまま回す。ただし次は読み替える。

- PR のタイトルは「【プリセット調査】{足したプリセットの名前、または『元にした事例の追記』}」
- `/create-pr` がユーザーに確認する場面（仕様の確認事項など）では質問せず、PR の本文の「レビューしてほしいポイント / 不安な箇所」に「確認してほしいこと」として書く
- PR の本文の「やったこと」に、足したプリセットごとに、元にした事例と**出典の URL**、新しい型と判断した理由（どのプリセットとどこが違うか）を書く。この回で作った・書き足した課題の URL も書く
- QA は、足したプリセットをチャットで提案させて選び、初期値で始まることを確かめる項目を入れる（ar360 の R24 正常と同じ形）
- 重大な指摘が 0 で CI が通ったら、ドラフトを外す。`main` への取り込みは人が行う
