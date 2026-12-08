# design.md

chat-ar-generator の UI デザイン仕様。UI を作る・直すときは、この文書とトークンの値だけを使う。

- トークンの実体は `src/styles/_variables.scss`。**色・サイズの生値を書いてよいのはこのファイルだけ**（`pnpm lint` が他の `.scss` / `.tsx` の生の色を検出して落とす）
- 長さは `rem()` で包む（`rem(16px)` → `1rem`）
- この文書とトークンファイルが食い違ったら、勝手にどちらかへ合わせず、どちらが正かを確認してから両方を揃える
- 仕様にない色・サイズ・コンポーネントが必要になったら、先にこの文書とトークンへ追加してから使う
- 文字と背景の組み合わせは `src/styles/tokens.test.ts` が 4.5:1 以上、アイコン・枠線・リングと背景の組は 3:1 以上を検査する。色を足す・変えるときは、このテストの組に足す
- 経緯と決定事項は `docs/specs/futuristic-ui.md`（テーマ）と `docs/specs/ui-refresh.md`（ボタンの 3 段・使用量・ショートカットなどの振る舞い）

目次: 1 テーマ / 2 色 / 3 タイポグラフィ / 4 寸法のトークン / 5 レイアウト / 6 コンポーネント / 7 振る舞いのパターン / 8 レスポンシブ / 9 Do's and Don'ts / 10 アイコン

---

## 1. ビジュアルテーマ

**全面ダーク + ネオン。深い紺〜黒の宇宙の中に、ガラス調のパネルが浮かび、シアンが光る。**

画面の背景は深い紺〜黒（`$color-bg`。端にごく淡いシアン・バイオレットの光を置く）。パネルは半透明のガラス調（`$glass-bg` + 淡い枠線）。アクセントはシアン（`$color-accent`）が主役で、主役の操作（送信・新しい AR を作る）・リンク・フォーカス・選択に使う。バイオレット（`$color-accent-2`）は補助で、パネルの淡い発光にだけ使う。発光は `box-shadow` による静的なもの（`$glow-*`）だけで、アニメーションさせない。動くのは待ち状態の回るアイコンだけ（`prefers-reduced-motion` のときは止まる）。

プレビューは、さらに暗いステージ（`$color-stage`）に置き、淡い枠と発光で浮かせる。

## 2. カラーパレットと役割

| トークン                  | 値        | 用途                                                              |
| ------------------------- | --------- | ----------------------------------------------------------------- |
| `$color-bg`               | `#070a14` | ページの背景                                                      |
| `$color-surface`          | `#0e1426` | パネル・カード・吹き出しの背景                                    |
| `$color-surface-raised`   | `#172040` | 入力欄・hover・選択肢の背景                                       |
| `$color-border`           | `#26304f` | 区切り線・パネルの枠（装飾。3:1 を満たさないので、操作の境界には使わない） |
| `$color-border-strong`    | `#5f70a8` | 入力欄・ボタン・トグルの枠（背景に対して 3:1 以上）               |
| `$color-text`             | `#e8edff` | 本文の文字                                                        |
| `$color-text-muted`       | `#a3aed0` | 補足の文字、ラベル                                                |
| `$color-accent`           | `#22d3ee` | 主役の塗り、リンク、フォーカスのリング、選択、アイコンの強調      |
| `$color-accent-strong`    | `#67e8f9` | accent の hover                                                   |
| `$color-accent-2`         | `#a78bfa` | 補助のアクセント（発光の色）                                      |
| `$color-on-accent`        | `#04121a` | accent の上の文字                                                 |
| `$color-stage`            | `#02040a` | プレビューのステージ（iframe の背景、空の状態）、3D・LP のキャンバス |
| `$color-stage-text`       | `#b9c4ee` | ステージの上の補足の文字                                          |
| `$color-disabled-bg`      | `#1a2240` | 無効なボタンの背景（不透明度で無効を表さない）                    |
| `$color-disabled-text`    | `#8f9bc2` | 無効なボタンの文字                                                |
| `$color-success`          | `#4ade9a` | 正常・成功                                                        |
| `$color-error`            | `#ff8a9a` | エラーの文字・枠・警告アイコン                                    |

## 3. タイポグラフィ

- フォント: `$font-family`（ヒラギノ角ゴ → Noto Sans JP → 游ゴシック → 既定のゴシック）。フォントの追加は依存を増やすので、必要になったら `/spec` で決める
- サイズ: `$font-size-sm`（12px: 補足・ラベル）/ `base`（14px: 本文）/ `lg`（16px: 説明文・一覧の項目・空状態の見出し）/ `xl`（20px: 画面の見出し）/ `2xl`（28px: トップの見出し）
- 太さ: `$font-weight-normal` / `bold`（見出し・ボタン・ラベル）
- 行の高さ: `$line-height-base`（1.6）、見出しは `$line-height-tight`（1.3）

## 4. 寸法のトークン

- 余白: `$spacing-xs`（4）/ `sm`（8）/ `md`（12）/ `lg`（16）/ `xl`（24）/ `2xl`（40）
- 角丸: `$radius-button`（8）/ `$radius-card`（12）。丸いボタンは 50%、切り替えのボタンは `$size-touch`
- 操作の大きさ: `$size-touch`（44px。ボタン・鉛筆・切り替えの高さの最小）
- フォーカス: `$focus-ring-width`（2px）/ `$focus-ring-offset`（2px）。`globals.scss` の `:focus-visible` が全体に効く。個別に `outline: none` にしない
- 影: `$shadow-card`（カード・吹き出しの浮き）
- 発光（静的）: `$glow-accent`（primary・secondary の hover）/ `$glow-accent-strong`（primary の hover）/ `$glow-accent-2`（パネル・ステージの淡い光）
- ガラス: `$glass-bg`（半透明の面）と `$glass-blur`（`backdrop-filter` のぼかし）
- アイコン: `$size-icon`（20px）/ `$size-icon-sm`（16px）

## 5. レイアウト

- トップ: 中央に幅 640px までのガラス調のカード（見出し・説明・ボタン・一覧）
- プロジェクト画面: 左にチャット、右にプレビューの 2 カラム（境目はドラッグ・キーボードで動かせる）。モバイルは縦に並べる
- プレビューは暗いステージとして、チャットより面積を取る。周りも暗いので、淡い枠と発光でステージの輪郭を見せる

## 6. コンポーネント

| コンポーネント | 場所                          | 状態                                                                                               |
| -------------- | ----------------------------- | -------------------------------------------------------------------------------------------------- |
| Icon           | `src/components/Icon/`        | 自前のインライン SVG（線画・`currentColor`・`aria-hidden`）。名前は型で縛り、未定義は例外 |
| Button         | `src/components/Button/`      | `primary`（塗り + 発光）/ `secondary`（ガラス + 枠線）/ `ghost`（文字だけ）。`icon` を渡すと文字の前にアイコン、子なしだとアイコンだけの正方形（`aria-label` と `title` を必ず付ける）。1 つの画面に primary は 1 つを基本にする |
| ProjectList    | `src/components/ProjectList/` | トップのプロジェクト一覧と「新しい AR を作る」。0 件のときは次の一歩を書く                         |
| ChatScreen     | `src/components/ChatScreen/`  | 左にチャット、右にプレビュー（モバイルは縦に並べる）。入力欄に例とショートカットの案内を出す        |
| UsageSummary   | `src/components/UsageSummary/` | 料金の 1 行だけを常に見せ、内訳と注記は `<details>` で開いたときだけ見せる                        |
| QuestionCard   | `src/components/QuestionCard/` | Claude の質問を A2UI（basic カタログ v1.0）で描く。A2UI の公開しているカスタムプロパティ（`--a2ui-*`）で色・角丸・余白をトークンに合わせ、内部のクラスは上書きしない        |
| PreviewPanel   | `src/components/PreviewPanel/` | 生成ページの iframe（暗いステージ）と、スマホで開く URL・QR コード。空の状態は説明を出す。鉛筆はアイコンだけのボタン           |

## 7. 振る舞いのパターン

- 通信中は、操作したボタンを `disabled` にし、待ち状態を文言で示す。失敗したら待ち状態から必ず抜け、`role="alert"` でエラーを出す（`.claude/rules/frontend.md`）
- エラー（`role="alert"`）は警告のアイコン、待ち状態（`role="status"`）は回るアイコンを文言の前に付ける（アイコンは `aria-hidden`、読み上げは文言だけ）
- 無効（disabled）は不透明度ではなく、専用の背景と文字のトークンで表す（文字が読めること）
- 送信は Cmd / Ctrl + Enter でもできる。Enter は改行。日本語の変換中は送らない

## 8. レスポンシブ

- ブレークポイント: `$breakpoint-mobile`（768px）未満をモバイルとして扱う
- モバイルでもボタン・切り替え・鉛筆は `$size-touch` 以上を保つ

## 9. Do's and Don'ts

- Do: トークンを使う。足りなければこの文書とトークンに足してから使う
- Do: 補足の文字は `$color-text-muted`、エラーの文字は `$color-error` を使う（4.5:1 を満たす）
- Do: 操作できる要素（入力欄・ボタン・トグル）の枠は `$color-border-strong`（3:1）。`$color-border` は装飾の区切りだけ
- Do: 新しい操作できる要素には、`globals.scss` の `:focus-visible` を消さずに使う
- Don't: `.scss` / `.tsx` に色の生値を書く
- Don't: 不透明度（opacity）で無効や強弱を表す（無効は専用トークン、強弱は Button の 3 段）。例外は、待ち状態の質問カード（`QuestionCard` の `[inert]`）。A2UI の中身に色のトークンを渡せないので、カード全体を薄くしている
- Don't: `outline: none` を個別に付ける。例外は分割バー（`SplitLayout` の `.divider`）で、リングの代わりに 3px のアクセントの線を出す
- Don't: 黒の塗りのボタンを作る（主役は primary、補助は secondary、控えめは ghost）
- Don't: 発光をアニメーションさせる。絵文字・記号の文字（✎ ＋ × ↑ ↓ ←）をアイコン代わりにする（`Icon` を使う）

## 10. アイコン

- 主役の操作（新しい AR を作る・送信・再送・画像を選ぶ・確定・部品を足す・一覧へ戻る）は「アイコン + 文字」
- 補助の操作（画像を添付・チャットをたたむ / 開く・鉛筆・上へ / 下へ / 削除・オブジェクトを足す / 削除・編集画面を閉じる）は「アイコンだけ」。`aria-label` と `title` は文言のまま付け、大きさは `$size-touch`（44px）以上
- 押し間違いが痛いもの（確認ダイアログの「捨てる」「編集を続ける」、「画像を使わない」）は文字だけ
- 色は `currentColor` で、周りの文字色に合わせる。アイコンと背景は 3:1 以上
