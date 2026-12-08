# design.md

chat-ar-generator の UI デザイン仕様。UI を作る・直すときは、この文書とトークンの値だけを使う。

- トークンの実体は `src/styles/_variables.scss`。**色・サイズの生値を書いてよいのはこのファイルだけ**（`pnpm lint` が他の `.scss` / `.tsx` の生の色を検出して落とす）
- 長さは `rem()` で包む（`rem(16px)` → `1rem`）
- この文書とトークンファイルが食い違ったら、勝手にどちらかへ合わせず、どちらが正かを確認してから両方を揃える
- 仕様にない色・サイズ・コンポーネントが必要になったら、先にこの文書とトークンへ追加してから使う
- 文字と背景の組み合わせは `src/styles/tokens.test.ts` が 4.5:1 以上を検査する。色を足す・変えるときは、このテストの組に足す
- 経緯と決定事項は `docs/specs/ui-refresh.md`

目次: 1 テーマ / 2 色 / 3 タイポグラフィ / 4 寸法のトークン / 5 レイアウト / 6 コンポーネント / 7 振る舞いのパターン / 8 レスポンシブ / 9 Do's and Don'ts

---

## 1. ビジュアルテーマ

**静かな明るい画面の中に、暗く大きなステージ（プレビュー）がある。**

360 度 AR は「内側から見る球」を見せるものなので、装飾で世界観を作らず、構成で伝える。周りの画面（チャット・一覧）は明るく静かに保ち、作ったもののプレビューだけを暗いステージ（`$color-stage`）に置いて、対比で主役にする。アクセント色は深い藍（インディゴ）の 1 色だけで、主役の操作（送信・新しい AR を作る）と、リンク・フォーカスに使う。

## 2. カラーパレットと役割

| トークン                | 値        | 用途                                                           |
| ----------------------- | --------- | -------------------------------------------------------------- |
| `$color-primary`        | `#3b3fd8` | 主役の操作の塗り、リンク、フォーカスのリング、自分の吹き出し   |
| `$color-primary-strong` | `#2f33c4` | primary の hover                                               |
| `$color-white`          | `#ffffff` | カード・吹き出し・入力欄の背景、primary 上の文字               |
| `$color-gray-100`       | `#f4f5f9` | ページの背景                                                   |
| `$color-gray-200`       | `#dfe2ec` | 区切り線、カードの枠                                           |
| `$color-gray-600`       | `#565b6e` | 補足の文字、ラベル（白・ページ背景の上で 6:1 以上）            |
| `$color-black`          | `#14161f` | 本文の文字                                                     |
| `$color-stage`          | `#0e1020` | プレビューのステージ（iframe の背景、空の状態）               |
| `$color-stage-text`     | `#c9cdf7` | ステージの上の補足の文字                                       |
| `$color-disabled-bg`    | `#e4e6ee` | 無効なボタンの背景（不透明度で無効を表さない）                 |
| `$color-disabled-text`  | `#5f6477` | 無効なボタンの文字                                             |
| `$color-success`        | `#0a6b4a` | 正常・成功                                                     |
| `$color-error`          | `#b3261e` | エラーの文字（白・ページ背景の上で 6:1 以上）、エラーの枠      |

## 3. タイポグラフィ

- フォント: `$font-family`（ヒラギノ角ゴ → Noto Sans JP → 游ゴシック → 既定のゴシック）。フォントの追加は依存を増やすので、必要になったら `/spec` で決める
- サイズ: `$font-size-sm`（12px: 補足・ラベル）/ `base`（14px: 本文）/ `lg`（16px: 説明文・一覧の項目・空状態の見出し）/ `xl`（20px: 画面の見出し）/ `2xl`（28px: トップの見出し）
- 太さ: `$font-weight-normal` / `bold`（見出し・ボタン・ラベル）
- 行の高さ: `$line-height-base`（1.6）、見出しは `$line-height-tight`（1.3）

## 4. 寸法のトークン

- 余白: `$spacing-xs`（4）/ `sm`（8）/ `md`（12）/ `lg`（16）/ `xl`（24）/ `2xl`（40）
- 角丸: `$radius-button`（8）/ `$radius-card`（12）。丸いボタンは 50%、切り替えのボタンは `$size-touch`
- 操作の大きさ: `$size-touch`（44px。ボタン・鉛筆・切り替えの高さの最小）
- アイコン: `$size-avatar`（32px。チャットの Bot のキャラクターの丸いアイコン。装飾なので CSS の背景画像で出す）
- フォーカス: `$focus-ring-width`（2px）/ `$focus-ring-offset`（2px）。`globals.scss` の `:focus-visible` が全体に効く。個別に `outline: none` にしない
- 影: `$shadow-card`（カード・吹き出しの浮き。淡い 2 段）

## 5. レイアウト

- トップ: 中央に幅 640px までのカード（見出し・説明・ボタン・一覧）
- プロジェクト画面: 左にチャット、右にプレビューの 2 カラム（境目はドラッグ・キーボードで動かせる）。モバイルは縦に並べる
- プレビューは暗いステージとして、チャットより面積を取る。ステージの周りは明るく静かにする

## 6. コンポーネント

| コンポーネント | 場所                          | 状態                                                                                               |
| -------------- | ----------------------------- | -------------------------------------------------------------------------------------------------- |
| Button         | `src/components/Button/`      | `primary`（塗り）/ `secondary`（枠線）/ `ghost`（文字だけ）。1 つの画面に primary は 1 つを基本にする |
| ProjectList    | `src/components/ProjectList/` | トップのプロジェクト一覧と「新しい AR を作る」。0 件のときは次の一歩を書く                         |
| ChatScreen     | `src/components/ChatScreen/`  | 左にチャット、右にプレビュー（モバイルは縦に並べる）。入力欄に例とショートカットの案内を出す        |
| UsageSummary   | `src/components/UsageSummary/` | 料金の 1 行だけを常に見せ、内訳と注記は `<details>` で開いたときだけ見せる                        |
| BotMessage     | `src/components/BotMessage/`  | Bot の発言（吹き出し・質問カード・画像の依頼カード・考えています…）の左にキャラクターの丸いアイコンを付ける。表情は `normal`（通常）/ `thinking`（考えています…の間）。画像は `public/character/`。アイコンは装飾なので読み上げない（経緯は `docs/specs/bot-character.md`） |
| QuestionCard   | `src/components/QuestionCard/` | Claude の質問を A2UI（basic カタログ v1.0）で描く。A2UI の公開しているカスタムプロパティ（`--a2ui-*`）で色と角丸だけをトークンに合わせ、内部のクラスは上書きしない        |
| PreviewPanel   | `src/components/PreviewPanel/` | 生成ページの iframe（暗いステージ）と、スマホで開く URL・QR コード。空の状態は説明を出す           |

## 7. 振る舞いのパターン

- 通信中は、操作したボタンを `disabled` にし、待ち状態を文言で示す。失敗したら待ち状態から必ず抜け、`role="alert"` でエラーを出す（`.claude/rules/frontend.md`）
- 無効（disabled）は不透明度ではなく、専用の背景と文字のトークンで表す（文字が読めること）
- 送信は Cmd / Ctrl + Enter でもできる。Enter は改行。日本語の変換中は送らない

## 8. レスポンシブ

- ブレークポイント: `$breakpoint-mobile`（768px）未満をモバイルとして扱う
- モバイルでもボタン・切り替え・鉛筆は `$size-touch` 以上を保つ

## 9. Do's and Don'ts

- Do: トークンを使う。足りなければこの文書とトークンに足してから使う
- Do: 補足の文字は `$color-gray-600`、エラーの文字は `$color-error` を使う（4.5:1 を満たす）
- Do: 新しい操作できる要素には、`globals.scss` の `:focus-visible` を消さずに使う
- Don't: `.scss` / `.tsx` に色の生値を書く
- Don't: 不透明度（opacity）で無効や強弱を表す（無効は専用トークン、強弱は Button の 3 段）。例外は、待ち状態の質問カード（`QuestionCard` の `[inert]`）。A2UI の中身に色のトークンを渡せないので、カード全体を薄くしている
- Don't: `outline: none` を個別に付ける。例外は分割バー（`SplitLayout` の `.divider`）で、リングの代わりに 3px の藍の線を出す
- Don't: 黒の塗りのボタンを作る（主役は primary、補助は secondary、控えめは ghost）
