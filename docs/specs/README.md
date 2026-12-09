# 仕様書

機能要望から確定した仕様を、機能ごとに 1 ファイルで置く。**実装の正はこのディレクトリ**で、コード・テスト・QA チェックリストの期待値はここから決める。

作り方・質問の進め方は `/spec` スキル（`.claude/skills/spec/SKILL.md`）にある。

## 原則

- 曖昧なまま実装しない。不明点はユーザーに質問し、答えを「決定事項」に残してから実装に入る
- 仕様書は実装と**同じ PR** に入れる。実装より先に（または同時に）コミットする
- 仕様が変わったら、仕様書を**上書きして**最新の状態を保つ（古い版は git の履歴に残る）。理由と PR を「変更履歴」に 1 行足す
- 推測で埋めた箇所を作らない。Claude が決めた細部（ユーザーに委ねられたもの）は「決定事項」の回答欄に「Claude が決定（理由）」と書く
- 秘密情報（パスワード・トークン・ログイン ID）や個人情報は書かない。依頼文に含まれていたら転記しない

## 形式

ファイル名は `<機能を表す英小文字とハイフン>.md`（例: `health-status.md`）。ひな形は [`_template.md`](./_template.md)。

必須の見出しと、未決事項が残っていないこと（`## 未決事項` が `なし`）は lint が検査する（`lint:specs`）。

## 一覧

| 仕様書 | 機能 | 状態 |
| ------ | ---- | ---- |
| [ar360-chat-generator.md](./ar360-chat-generator.md) | チャットで 360 度 AR ページを作る | 確定 |
| [ui-refresh.md](./ui-refresh.md) | UI の刷新（ビジュアルテーマと主要画面） | 確定 |
| [stacked-pr-workflow.md](./stacked-pr-workflow.md) | 検証できる単位で PR を積み上げる運用 | 確定 |
| [bot-character.md](./bot-character.md) | Bot のキャラクターアイコンと、Bot の文言から「Claude」を外す | 確定 |
| [protected-config-bash-confirmation.md](./protected-config-bash-confirmation.md) | 保護対象の確認を Bash では出さない（読み取りだけのコマンドは確認しない） | 確定 |
| [ci-minutes-reduction.md](./ci-minutes-reduction.md) | CI の実行時間を減らす（ミューテーションは PR ではローカル・全体は隔週、ドラフト PR では CI を動かさない） | 確定 |
