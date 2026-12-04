# chat-ar-generator

チャットでユーザーにヒアリングしながら AR の Web ページを構築・配信するシステム。

## 作成できる AR のタイプ

| タイプ | 元にするプロジェクト |
| --- | --- |
| 画像トラッキング AR | `activeguild/8thwall-react-three-fiber`（React 依存を外し、素の three.js に） |
| タップ検出（平面検出）AR | `activeguild/world-tracking-zan` |
| 360 度 AR | `activeguild/360ar` |

## 方針

- チャット UI は A2UI（https://a2ui.org/）を使う
- ユーザーと Claude は API 経由でやりとりする
- 各 AR プロジェクトの技術を、Web ページに読み込める JavaScript に変換する（中核技術）
- 出力する Web ページは単体で動作する（アセットは別）
- モーションセンサー・カメラなど、ユーザー操作が必要な許可を考慮する
- まずはシンプルに始め、ローカルで検証を重ねる
- 開発のハーネスは `activeguild/ar-studio` をベースにする
