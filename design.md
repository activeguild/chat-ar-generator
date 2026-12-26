# design.md

chat-ar-generator の制作アプリ（トップ・作成画面・編集画面）の UI デザイン仕様。UI を作る・直すときは、この文書のルールと部品だけを使う。
生成する AR ページ（`runtime/`）は対象外で、`design-ar.md` に従う（利用者が色や書体を選び、景色の上に重ねるため、決まりが違う）。

- トークンの実体は `src/styles/_variables.scss`。値はそこだけに書き、この文書には**使い分け**を書く
- 正はこの文書。目で見る見本は、アーティファクト「画面の改善案」にある（画面ごとの見本と「デザインルールと部品」。リポジトリの外にあり、URL はプロジェクトの指示に書いてある）
- この文書とコードが食い違ったら、勝手にどちらかへ合わせず、どちらが正かを確認してから両方を揃える

目次: 0 UI を変えるときの手順 / 1 テーマ / 2 色 / 3 タイポグラフィ / 4 寸法 / 5 レイアウト / 6 コンポーネント / 7 振る舞いのパターン / 8 レスポンシブ / 9 Do's and Don'ts

---

## 0. UI を変えるときの手順

1. **1 章の 2 つの原則で、置く場所とアイコンにするかを決める**。毎回使わないものは、最初に見える範囲に置かない
2. **6 章の「どれを使うか」で部品を選ぶ**。ある部品で足りるなら、新しい見た目を作らない
3. 足りないときは、まず今の部品に種類（`variant`）や props を足せないかを考える。画面の `.module.scss` で部品の色や角丸を上書きしない（置く場所の余白・幅・高さと、6.2 に書いた丸いボタンの指定はよい）
4. それでも新しい部品・トークンが要るときは、**先にこの文書へ書いてから**作る。書くのは、名前・いつ使うか・状態（hover / 押せない / 選んだ / 誤り）
5. 同じ見た目を 2 か所目に書きそうになったら、写さずに部品へ切り出す

次は `pnpm lint` が落とす（`scripts/check-design-tokens.ts`・`scripts/check-design-system.ts`）:

- 色の生値。文字の大きさ・太さ・行の高さ・角丸・重なりの順・余白に、トークンでない値を書くこと
- 共通の部品を使わない `<button>`（持ってよいファイルは `scripts/check-design-system.ts` の一覧だけ）と、手書きの `<svg>`
- この文書に載っていないトークンと部品、載っているのにコードに無いトークンと部品

## 1. ビジュアルテーマ

淡い青の地に、枠線の無い白い面を置く。

### 画面をシンプルに保つ 2 つの原則

迷ったら、ほかのルールよりこの 2 つを優先する。

1. **利用頻度の少ない機能は、ファーストビューで見せない**。画面を開いて最初に見える範囲には、その画面で毎回使うものだけを置く。たまに使うものは、横の欄（SidePanel）・開閉する欄（FoldGroup・PublishFold）・選んだときだけ出る行の中（EditorRow）にしまう
   - 機能を足すときは、先に「毎回使うか」を決める。毎回とは言えないものは、しまう側に置く。迷ったらしまう
   - しまった機能の入口は、まとめて 1 つのアイコンかボタンにする（作成画面の「設定」「公開する」）
   - 例外は、直さないと先へ進めない誤りの知らせと、消える前に確かめる問い。しまわずに出す
2. **アイコンを使ったほうがシンプルになるなら、アイコンを使う**。文字のボタンを足す前に、アイコンにできないかを考える。形だけで伝わる操作はアイコンだけに、迷う操作はアイコンと文字にする（分け方は 6.3）
   - アイコンだけにしても、名前（`label`）は必ず付ける。意味を考えないと分からないアイコンは、シンプルになっていないので文字を添える

### 見た目

- 青（`$color-primary`）は、いちばん押してほしい操作と、いま選んでいるものだけに使う。飾りに使わない
- 塗りの青いボタンは、1 つのまとまり（画面の上の段・横の欄・カード）に 1 つまで。同格の操作が並ぶときだけ例外にする（PrintPoster の「作る」）
- 面の区切りは、地の色の差と余白で付ける。線は、白い面の**中**を区切るときだけ使う
- 影は、絵の上に浮くボタンと、画面に重なる欄だけに付ける。グラデーションは使わない
- ダークモードには対応しない。OS がダークモードでもライトの配色で出す（`src/app/globals.scss` の `:root` で `color-scheme: light`）。A2UI は `:root` に `color-scheme: light dark` を付けるので、これを外すと A2UI の文字と入力欄が暗くなる
- ただし iframe（プレビュー・編集画面の生成ページ）は `color-scheme: light dark` にして、生成ページを本物と同じく OS の配色で出す（`src/app/globals.scss`）。親の color-scheme を iframe の中の `prefers-color-scheme` に反映するブラウザがあるため
- A2UI の部品の今の見た目（余白・色）は、A2UI のテーマの変数で決まり、ソースの `var()` の最後の既定値とは違う。案を出す前に画面で測る（例: 選択肢のチップの A2UI の既定は、間隔 2px・内側の余白 上下 4px・左右 8px・背景 薄い灰。このアプリでは間隔だけを `$spacing-sm` に変えている）

## 2. カラーパレットと役割

### 地と面

| トークン | 用途 |
| --- | --- |
| `$color-page` | トップ・作成画面・編集画面の地 |
| `$color-white` | 地の上の面（カード・欄）、塗りのボタンの文字 |
| `$color-tint` | 主役の入力欄の囲み、切り替えの帯、選んだ行、白い面の中の「足す」ボタン、色のついた地の上の hover |
| `$color-field` | 編集画面の入力欄・選択欄の地 |
| `$color-gray-100` | 白い面の中の hover・控えめなまとまりの地 |
| `$color-gray-200` | 白い面の中の区切り線、選択肢・小さいカードの枠線、画像を待つ間の地 |

### 文字と印

| トークン | 用途 | 置いてよい地（文字のコントラスト比 4.5 以上） |
| --- | --- | --- |
| `$color-black` | 本文、見出し、アイコン。黒い塗りのボタンの地 | すべて |
| `$color-tint-text` | `$color-tint`・`$color-page` の上の見出しとボタンの文字 | すべて |
| `$color-gray-700` | 補足の文字、日時 | すべて |
| `$color-primary` | 押せる文字、選んだものの文字と枠線、塗りのボタンの地 | `$color-white` だけ |
| `$color-success` | 正常・成功 | `$color-white`・`$color-field`・`$color-gray-100` |
| `$color-error-text` | エラーの文 | すべて |
| `$color-error` | 誤りのある欄の**枠線**と印 | 文字には使わない（白の上でも 3.3） |
| `$color-gray-600` | 印（下向きの矢印・つまみ） | 文字には使わない（白の上でも 4.49） |

- 今ある画面には、`$color-gray-600` の補足と `$color-error` のエラーの文が残っている。新しく書く文字では使わず、その部品の見た目を直すときに `$color-gray-700`・`$color-error-text` へ替える
- `$color-primary` の文字に、hover の地（`$color-gray-100`・`$color-tint`）を重ねない（4.5 に届かない）
- 状態を**色だけで伝えない**。選んだ・終わった・誤りには、印・枠線・文のどれかを添える
- 押せないものは、ボタンごと薄くする（`opacity: 0.3`）。待っている間の文言を読ませたいときは薄くしない（`compact`、ExamplePicker の「作成中…」）

## 3. タイポグラフィ

書体は `$font-family`、行の高さは `$line-height-base`。太さは `$font-weight-normal` と `$font-weight-bold` の 2 つだけ。

| 役割 | 大きさ | 太さ | 例 |
| --- | --- | --- | --- |
| 大事な数・画面全体の案内 | `$font-size-xl` | 太字 | 使用量の金額、ドラッグ中の案内 |
| 画面・まとまりの見出し | `$font-size-lg` | 太字 | つづきから、横の欄の見出し、編集画面の題名 |
| チャットの入力欄 | `$font-size-input` | 普通 | これより小さいと、iPhone が打つときに画面を拡大する |
| 本文・ボタン・欄の中の見出し | `$font-size-base` | 本文は普通、ボタンと見出しは太字 | |
| 補足・欄の名前・エラーの文 | `$font-size-sm` | 普通 | 日時、入力欄の名前、選択肢の下の名前 |

- `$font-size-sm` より小さい文字は使わない
- トップの主役の入力欄だけは、見出しと同じ `$font-size-lg` で打たせる（IdeaForm）

### 文言

- ボタンは「〜する」「〜を作る」の動詞か、「戻す」のような短い動作の名前にする。「OK」「はい」にしない
- 待っている間は「〜しています…」（短い所では「作成中…」）。終わったら「〜しました」
- エラーは、**何が起きたか**と**次にどうすればよいか**の順に書く。英語・エラーの番号を出さない

## 4. 寸法のトークン

### 余白

| トークン | 用途 |
| --- | --- |
| `$spacing-xs` | 印と文字の間、名前と入力欄の間 |
| `$spacing-sm` | 並んだボタン・選択肢の間、小さい部品の内側 |
| `$spacing-md` | 欄と欄の間、白い面の内側、画面の列の間 |
| `$spacing-lg` | 見出しと中身の間、カードの間、広い面の内側 |
| `$spacing-xl` | 主役のボタンの左右 |
| `$spacing-2xl` | 画面の端の余白、選択欄の印の分の余白 |
| `$spacing-3xl` | 画面の中の、大きなまとまりどうしの間 |

### 角丸

大きい面ほど大きくする。面の中に置く物は、外の面より小さい角丸にする。

| トークン | 用途 |
| --- | --- |
| `$radius-composer` | 画面の柱になる面（主役の入力欄・チャット・プレビュー・編集画面の列・横の欄） |
| `$radius-tile` | 枠線の無いカード、吹き出し |
| `$radius-control` | 編集画面の入力欄、アイコンのボタン（`ghost`）、`soft` のボタン、切り替えの帯、一覧の行 |
| `$radius-card` | 白い面の中の小さいカード、`compact` のボタン、帯の中で選んだもの |
| `$radius-button` | 四角いボタン、見本つきの選択肢、見本の画像 |
| `$radius-pill` | 高さ `$size-touch` までの丸いボタン（画面の主役の操作と、案のボタン） |

丸いアイコン（Mascot）だけは `50%` にする。

### 大きさ

| トークン | 用途 |
| --- | --- |
| `$size-touch` | 画面の上の段・プレビューの上など、指で押す主な操作の高さ |
| `$size-row-action` | 行の中・白い面の中の操作と、編集画面の入力欄の高さ |
| `$size-icon-button` | 枠線のあるアイコンのボタン、案のボタンの高さ。これより低いボタンは `compact` だけ |
| `$size-icon` | ボタンの中のアイコン。文字に添えるときは 14〜18px |
| `$size-composer-frame` | 主役の入力欄の囲みの太さ |
| `$size-side-panel` | 横の欄の幅 |
| `$size-mascot` | マスコットのアイコン |
| `$size-thumbnail-width` / `$size-thumbnail-height` | 一覧・貼り付けた画像の見本 |
| `$size-photo-sample` | 3D の編集画面の、撮った写真の見本の幅 |
| `$size-color-sample` | 選択肢の色の見本の高さ |

### 影と重なり

- 影は `$shadow-raised`（絵の上に浮かせるボタン）と `$shadow-panel`（横の欄）だけ
- 重なりの順は、下から `$z-local`（部品の中で上に重ねるもの）、`$z-side-panel`（横の欄）、`$z-overlay`（編集画面）、`$z-drop`（ドラッグ中の案内）

## 5. レイアウト

- トップ: 地は `$color-page`、中身は幅 880px まで。上からロゴ・入力欄（IdeaForm）・つづきから・例から始める（`docs/specs/top-page-look.md`）
- 作成画面: 地は `$color-page`。毎回使うもの（会話・入力欄・プレビュー）だけを出し、たまに使うものは、押すと右に重なる横の欄（SidePanel）にしまう（`docs/specs/create-screen-look.md`）
- 編集画面: 地は `$color-page`。左の一覧と右の設定は白い角丸（`$radius-composer`）、中央は切り替えの行とビュー。選んだ物に効くボタンは一覧の選んだ行の中（EditorRow）に、たまに直す設定は開閉する欄（FoldGroup）にしまう（`docs/specs/editor-look.md`）。右の設定は、狭い画面でも 256px より細くしない（左の一覧は画面の 22% まで細くする。`docs/specs/editor-narrow-width.md`）。中身の幅は最小で約 232px（スクロールバーが場所を取る環境では約 217px）になるので、横に並べるものは縮めるか折り返す

## 6. コンポーネント

部品は `src/components/<名前>/` にある。

### 6.1 どれを使うか

| やりたいこと | 使うもの |
| --- | --- |
| そのまとまりで、いちばん押してほしい操作 | `Button` の `primary` |
| 塗りのボタンのとなりの、控えめな選択肢 | `Button` の `outline` |
| 白い面の中で、欄や物を足す・選び直す | `Button` の `soft` |
| 欄や一覧の行の中の、ついでの操作（保存・コピー・戻す） | `Button` の `compact` |
| 押すとファイルを保存する・ページへ移る（ボタンの見た目） | `ButtonLink`（種類は `Button` と同じ） |
| 形だけで伝わる操作 | `IconButton`（分け方は 6.3） |
| 2〜4 個から、いつも 1 つを選ぶ（見え方・操作の切り替え） | `SwitchGroup` |
| 値を選ぶ・打つ（編集画面の設定） | `EditFields` の各欄 |
| 絵や色の見本を見て選ぶ | 会話では `SampleChoices`、編集画面では `ScenePicker`・`ShapePicker`・`LayoutPicker`・`MotionPicker`・`EntrancePicker`・`TapPicker`・`PalettePicker`・`SeasonPicker`・`LpThemePicker`、LP に足す部品は `LpLayers` の中の、LP の背景の模様・見出しの飾り・ボタンの動きは `LpInspector` の中の、周囲の演出は `SceneInspector` の `AmbientFields` の中の、見つけたときの光は `PartsInspector` の中の `SamplePicker`、画像の上の置き場所は `PlacePicker`、環境音・押したときの音・クリアの音は `FoldGroup` の中の `SampleChoices`、360 度の背景の正面の向きは `FoldGroup` の中の `FrontPicker`。新しく作るときも 6.4 の選択肢の状態にそろえる |
| たまに直す設定をしまう | 編集画面では `FoldGroup`、「公開する」の欄では `PublishFold` |
| たまに使う機能をまるごとしまう | `SidePanel` |

### 6.2 共通の部品

| 部品 | 内容 |
| --- | --- |
| `Button` | 文字の（アイコンを添えてもよい）ボタン。種類は下の表。同じファイルの `ButtonLink` は、同じ見た目のリンク |
| `IconButton` | 形で伝わる操作の、アイコンだけのボタン。種類は下の表。`label` を読み上げと吹き出しに出す（`docs/specs/icon-buttons.md`） |
| `PublishFold` | 「公開する」の欄の、作る物・確かめる物ごとの開閉する欄。枠線 `$color-gray-200`・角丸 `$radius-card`、見出しは太字で、左に `$color-primary` の印。確かめてほしいことがあるときだけ、見出しの横に `$color-error-text` の丸い枠の短い文（`badge`）を出す。中には、説明の文・入力・塗りの「〜を作る」・できた物・`compact` の保存の順に置く |
| `SwitchGroup` | どれか 1 つを選ぶ切り替え（プレビュー・操作・視点・画面の大きさ）。`$color-tint` の帯の中で、選んだものだけ白い地・`$color-primary` |
| `FoldGroup` | 編集画面の右の設定の、開閉する欄。上に `$color-gray-200` の線、太字の名前と右端に下向きの印（開くと上向き）。中に誤りがある間は開いたまま |
| `KeepHeight` | 見た目を持たない入れ物。編集画面の列の末尾の、誤りの欄や、部品を足すボタンとアップロードの欄を包む。同じ項目を直している間は、欄が消えても高さを残し（幅が変わったら測り直す）、上の選択肢の位置が動かないようにする（`docs/specs/editor-sound-samples.md` の R1） |
| `SidePanel` | たまに使うものをしまう、画面の右に重ねる白い欄（幅 `$size-side-panel`・`$radius-composer`・`$shadow-panel`。モバイルは画面いっぱい）。上の行に見出し（`$font-size-lg`）と「閉じる」。後ろは暗くせず、使える（`docs/specs/create-screen-look.md`） |
| `EditFields` | 編集画面の入力欄。枠の無い `$color-field` の地（高さ `$size-row-action`・角丸 `$radius-control`）で、誤りのあるときだけ `$color-error` の枠と理由。選択欄の右に下向きの印。色を消すなどのボタンは入力欄の右（細い列では次の段の右端） |

`Button` の種類:

| 種類 | 見た目 | hover |
| --- | --- | --- |
| `primary`（既定） | 地 `$color-primary`・文字 `$color-white`・角丸 `$radius-button`。画面の主役の操作では、高さ `$size-touch`・角丸 `$radius-pill` にする（公開する・確定） | 薄くなる |
| `secondary` | 地 `$color-black`・文字 `$color-white`。**黒い塗り**で、控えめなボタンではない。残っているのは UploadCard の「使わない」の答えだけ。新しく使わない | 薄くなる |
| `outline` | 地 `$color-white`・枠線と文字 `$color-primary` | 薄くなる |
| `soft` | 地 `$color-tint`・文字 `$color-tint-text`・角丸 `$radius-control`・高さ `$size-row-action` | 薄くなる |
| `compact` | `outline` より低く、角丸 `$radius-card`。押せないときは枠線 `$color-gray-200`・文字 `$color-gray-700`（待つ間の文を読めるように、薄くしない） | 地が `$color-primary`・文字が `$color-white` |

`IconButton` の種類:

| 種類 | 見た目 | 使う所 |
| --- | --- | --- |
| `plain`（既定） | `$size-icon-button` 角・地 `$color-white`・枠線 `$color-gray-200` | 白い面の中で、単独で置く操作 |
| `primary` | `$size-icon-button` 角・地 `$color-primary`。チャットの送信は `$radius-pill` で丸くする | 送信など、まとまりの主役の操作 |
| `ghost` | `$size-row-action` 角・枠も地も無い | 見出しの行など、いくつか並べる操作 |

### 6.3 アイコン

- Lucide（`lucide-react`）だけを使う。記号の文字（✎ など）や手書きの SVG で代用しない
- **アイコンだけ**にするのは、形だけで伝わる操作（閉じる・元に戻す・送信・削除・複製・編集）。必ず `label` を付ける
- 形だけでは迷う操作は、**アイコンと文字**にする（公開する・ダウンロード・足す）
- 取り消せない確認の返事や、文そのものが内容のもの（質問の選択肢・案）は、**文字だけ**にする
- 同じ操作には、どの画面でも同じアイコンを使う。分け方の一覧は `docs/specs/icon-buttons.md`

### 6.4 状態のそろえ方

| 状態 | 見せ方 |
| --- | --- |
| hover | 白い面の中は地を `$color-gray-100`、色のついた地の上は `$color-tint`、選択肢は枠線も `$color-primary`。新しく書くときは、タッチの端末に色が残らないよう、`@media (hover: hover)` の中に書く |
| 選んだもの | `aria-pressed="true"`。選択肢は枠線と文字を `$color-primary`、一覧の行は地を `$color-tint` にして太字、切り替えは白い地と `$color-primary` の文字 |
| キーのフォーカス | ブラウザの枠を消さない。消すのは、代わりの枠（2px）を外側の面に出すときだけ（IdeaForm・チャットの入力欄） |
| 押せない | `disabled` にし、`opacity: 0.3` と `cursor: not-allowed` |
| 誤り | `aria-invalid="true"` で枠線を `$color-error`、すぐ下に理由の文（`$font-size-sm`・`$color-error-text`・`role="alert"`） |

- 選んだものには、hover の地を付けない（`$color-primary` の文字が読みにくくなる）
- 今ある画面には、薄さの違うもの（SwitchGroup の 0.5、PartsHierarchy の「足す」の 0.4）と、選んだものにも hover の地が付くもの（ScenePicker・PalettePicker）が残っている。写さずに、その部品の見た目を直すときに表へそろえる

### 6.5 トップの部品

| 部品 | 内容 |
| --- | --- |
| `ProjectList` | トップの中身。入力欄（IdeaForm。中に枠の無い「質問に答えながら作る」）、つづきから、例（ExamplePicker）を縦に並べる。つづきからは白いカード（`$radius-tile`）を 2 列（モバイルは 1 列）で新しい 6 件まで出し、残りは「すべて見る（N 件）」にしまう。0 件なら欄ごと出さない。カードは左に見本の画像（ProjectThumbnail）、中に名前と、種類・書き出しの状態（書き出し済みはチェックの印と `$color-success`）・日時（`$font-size-sm`・`$color-gray-700`）、右に「AR ページを開く」「これを元に作る」のアイコン（`$size-row-action` 角）（`docs/specs/top-page-look.md`・`docs/specs/project-list-status.md`・`docs/specs/duplicate-project.md`） |
| `ProjectThumbnail` | 一覧の行の見本の画像（96×64・角丸 `$radius-button`・地は `$color-gray-200`）。360 度の背景は枠いっぱい、かざす画像は全体を入れる。画像が無い・読めないときは地だけ（`docs/specs/project-list-thumbnail.md`） |
| `Logo` | トップの「Chat de AR」のロゴ（魔法使いのカメレオンつき。幅 460px まで）。画像が読めないときは代わりの文を太字で出す（`docs/specs/top-page-look.md`） |
| `IdeaForm` | トップの主役の「作りたいものを書いて始める」。`$color-tint` の囲みに見出し（ラベルを兼ねる）、その中の白い面（`$radius-composer`）に枠の無い 3 行の入力欄と、右下に塗りの「作る」（上向き矢印の印）。打っている間は白い面に 2px の `$color-primary` の枠を出す（`docs/specs/start-from-idea.md`・`docs/specs/top-page-look.md`） |
| `ExamplePicker` | トップの「例から始める」。絵（8:5）・名前（太字）・使いみち（`$font-size-sm`・`$color-gray-700`）の、枠線の無い白いカード（`$radius-tile`）を 3 列（モバイルは 2 列）で並べる。することごとに分け、小さな見出し（`$font-size-base` の太字・`$color-tint-text`）「まわりを見回す」「ポスターやカードにかざす」を付ける（まとまりの間は `$spacing-xl`）。hover は背景 `$color-tint`。絵は `public/examples/`（`docs/specs/start-from-example.md`・`start-from-image-example.md`） |

### 6.6 作成画面の部品

| 部品 | 内容 |
| --- | --- |
| `SplitLayout` | 作成画面の骨組み。左のチャットと右のプレビューの幅を、間の線をなぞって変える。チャットをたたむと細い帯に「チャットを開く」だけを残す。モバイルは縦に並べる |
| `ChatScreen` | 左に白い角丸（`$radius-composer`）のチャット、右にプレビュー（モバイルは縦に並べる）。見出しの行に、一覧へ戻る・題名・「前の内容に戻す」「設定」「チャットをたたむ」のアイコン（`ghost`）。AI の発言は枠の無い文、ユーザーの発言は塗りの吹き出し（`$radius-tile`、右下だけ `$radius-button`）。入力欄は IdeaForm と同じ `$color-tint` の囲みで、左下に「画像を添付」、右下に丸い「送信」。書き出し直した発言の下に、変わった所を `$font-size-sm`・`$color-gray-700` で、発言の左端にそろえて出し、いちばん新しい回だけ、その下に `compact` の「この変更を元に戻す」を置く（`docs/specs/create-screen-look.md`・`docs/specs/chat-change-summary.md`・`docs/specs/chat-undo-change.md`） |
| `Mascot` | AI の話し手のマスコット（魔法使いのカメレオン。`$size-mascot` の丸いアイコンで、余白は付けない。表情は 通常 / 考え中 / ウィンク）。画像は `public/mascot/`。チャット画面だけで使う（`docs/specs/chat-mascot.md`・`docs/specs/wizard-mascot.md`） |
| `QuestionCard` | Claude の質問を A2UI（basic カタログ v1.0）で描く。A2UI の部品の見た目は A2UI の既定のまま。ただし選択肢のチップは、間隔を `$spacing-sm`、選択していないチップの hover を背景 `$color-gray-100`・枠線 `$color-primary` にする（`docs/specs/choice-chip-style.md`）。AR ページを書き出した後の質問には、「送信」の下に A2UI の既定のボタン（枠線つき）で「残りはお任せで仕上げる」を出す（`docs/specs/chat-leave-rest.md`） |
| `SampleChoices` | 質問カードの、見本を見て選ぶ選択肢。型・景色・形・周囲の演出・LP の背景の模様・写真の枠・並べ方・LP の部品の画像（横:縦 2:1。`docs/specs/preset-choice-samples.md`・`docs/specs/scene-choice-samples.md`・`docs/specs/shape-choice-samples.md`・`docs/specs/ambient-choice-samples.md`・`docs/specs/pattern-choice-samples.md`・`docs/specs/photo-frame-choice-samples.md`・`docs/specs/layout-choice-samples.md`・`docs/specs/lp-part-choice-samples.md`。まとめた質問のカードでは形だけ。`docs/specs/first-card-shape-samples.md`）か、360 度の季節・行事の景色の画像の下に物の色の帯を重ねたもの（画像トラッキングは周囲の演出の画像だけ。`docs/specs/season-choice-samples.md`）か、色の帯（高さ `$size-color-sample`・枠線 `$color-gray-200`・色の数で等分。`docs/specs/color-choice-samples.md`）か、LP の小さな見本（横:縦 2:1・枠線 `$color-gray-200`。セットの背景・書体の「タイトル」とボタン。`docs/specs/look-choice-samples.md`）か、物の揺れ方の動く見本（横:縦 2:1・`$color-tint` の面に `$color-tint-text` のプレゼント箱の印。返答待ちの間と「視差効果を減らす」が ON のときは止める。`docs/specs/motion-choice-samples.md`）か、物の登場のしかたの動く見本（面と印は揺れ方と同じ。3 秒ごとに登場をくり返し、枠の外は見せない。止めるときは登場し終えた姿にする。`docs/specs/entrance-choice-samples.md`）か、LP の見出しの飾り・開始ボタンの動きの見本（横:縦 2:1・枠線 `$color-gray-200`・`$color-white` の面の中央に、`$font-size-lg` の「タイトル」か `$color-primary` の「はじめる」のボタン。飾り・輪は `$color-primary`。動きを止めるときは、輪・光の帯を出したままにする。`docs/specs/lp-accent-choice-samples.md`）か、物を押したときの演出の動く見本（面と印は揺れ方と同じ。印から粒が弾ける（画像トラッキングは上から降る）のを 3 秒ごとにくり返し、枠の外は見せない。粒は `$color-primary`、ハートは `$color-error`、紙吹雪は `$color-success` も混ぜる。止めるときは粒の広がった姿にする。`docs/specs/tap-choice-samples.md`）か、画像を見つけたときの光の動く見本（横:縦 2:1・`$color-tint` の面の中央に、かざす画像に見立てた `$color-tint-text` の四角。`$color-white` の芯と `$color-primary` のにじみの光が走り、途中で `$color-white` のプレゼント箱の印が出るのを 3 秒ごとにくり返す。止めるときは光と印の見えた姿にする。`docs/specs/found-light-choice-samples.md`）か、環境音・押したときの音の「聞く」（高さ `$size-icon-button` ＋上下 `$spacing-sm` の `$color-tint` の面の中央に IconButton。鳴っている間は「止める」、鳴らせない端末では押せない印。聞くだけでは選ばれない。`docs/specs/sound-choice-samples.md`・`docs/specs/tap-sound-choice-samples.md`）の下に文（`$font-size-sm`）を書いたボタンを格子（間隔 `$spacing-sm`）に並べ、選んだものは枠線（2px 相当）と文字を `$color-primary` にする。見本の無い選択肢は文だけ。hover はチップと同じ。キーのフォーカスは外に 2px の `$color-black` の枠 |
| `UploadCard` | Claude が画像・動画・声を頼むカード。QuestionCard と同じ枠（枠線 `$color-gray-200`・角丸 `$radius-card`）に、ファイルを選ぶボタンと使わないときの答え |
| `WaitNote` | チャットの「考えています…」の下に、10 秒たったら足す案内（時間の目安・ほかのタブを見ていてよいこと）。`$font-size-sm` で、色は「考えています…」と同じ `$color-gray-700`（`docs/specs/chat-wait-note.md`） |
| `PastedImage` | チャットの入力欄の上の、貼り付けた画像の確認。見本（`$size-thumbnail-width` × `$size-thumbnail-height`・全体を入れる）の右に「この画像を送る」（塗り）と「やめる」（枠線）。枠線 `$color-gray-200`・角丸 `$radius-card`。ファイルをドラッグしている間の案内は ChatScreen が画面全体に重ね、中央に `$color-primary` の点線の枠で出す（`docs/specs/chat-drop-paste-image.md`） |
| `NextRequests` | チャットの入力欄の上の「次に頼めること」（見出しは読み上げだけ）。案の丸いボタン（`$font-size-sm`・枠線 `$color-gray-200`・背景 `$color-white`・間隔 `$spacing-sm`、hover は背景 `$color-gray-100`・枠線 `$color-primary`）を 4 つまでと、続けて「ほかの案」のアイコン（`docs/specs/next-requests.md`）。プレビューの物・部品を押すと、その頼み方に替わり、いちばん上に「「りんご」を直す」の見出し（`$font-weight-bold`）と、右に「閉じる」のアイコン（`ghost`）が付く（`docs/specs/chat-point-object.md`・`chat-point-part.md`） |
| `PreviewPanel` | 生成ページの iframe（枠線なし・`$radius-composer`）を 2 つまで並べ、右上に編集の鉛筆（`$size-touch` 角・`$shadow-raised`）。上の行の左に切り替え（`$color-tint` の帯の中で、選んだものだけ白い地・`$color-primary`）、右に「スマホで開く」のアイコンと、塗りの丸い「公開する」。モバイルは 1 つずつ（`docs/specs/create-screen-look.md`） |
| `PublishPanel` | 横の欄の「公開する」の中身。いちばん上に PageTexts、次に塗りの「ZIP でダウンロード」と注意の文、その下に PrintQr・EmbedCode・ShareCard・AnnounceText |
| `PageTexts` | 「公開する」の欄のいちばん上の「公開の前に、文を確かめる」（PublishFold）。`compact` の「全部の文をコピー」と、まとまりごとの文の一覧。仮の文かもしれない文は `$color-error-text` の枠と「仮の文かもしれません」、見出しの横に数（PublishFold の `badge`）（`docs/specs/publish-text-check.md`）。過ぎた日時・合わない曜日も同じ枠と太字の短い文で伝え、1 つの文に印が重なるときは縦に並べる（`docs/specs/publish-date-check.md`） |
| `PrintQr` | 「公開する」の欄の「印刷用の QR コードを作る」（PublishFold）。URL の入力・QR コード・PNG と SVG の保存（`compact`）。LP にロゴがあるときは、URL の欄の下にチェックを 2 つ（「QR コードの真ん中にロゴを入れる」と、ロゴを入れるときだけ選べる「ロゴの下に開始ボタンの色を敷く」）縦に並べ、塗りの「QR コードを作る」をその下に置く（`docs/specs/qr-logo.md`） |
| `PrintPoster` | PrintQr で QR コードを作った後、同じ欄の下に出す「印刷する紙と SNS の画像」。区切り線 `$color-gray-200` の下に見出し・案内の文の入力、絵を入れるチェック、塗りの「ポスターを作る」「配るカードを作る」「シールを作る」「卓上 POP を作る」「SNS の画像を作る」（同格）、作った物ごとに見本（幅 240px）と PNG の保存。SNS の画像は、投稿用（4:5）・ストーリーズ用（9:16）・横長の画面用（16:9）が一緒に出る（`docs/specs/print-poster.md`・`docs/specs/print-poster-picture.md`・`docs/specs/print-cards.md`・`docs/specs/print-stickers.md`・`docs/specs/print-pop.md`・`docs/specs/sns-post-image.md`・`docs/specs/sns-story-image.md`・`docs/specs/wide-screen-image.md`） |
| `EmbedCode` | 「公開する」の欄の、PrintQr の次の「サイトに埋め込むコードを作る」。PublishFold に URL の入力・高さの選択、作ったコード（読み取り専用・等幅）、`compact` の「コードをコピー」、使い方（`docs/specs/embed-code.md`） |
| `ShareCard` | 「公開する」の欄の、EmbedCode の次の「リンクを送ったときのカードを付ける」。PublishFold に URL の入力、絵を入れるチェック、カードの見本（幅いっぱい、最大 360px）、`compact` の「カードを付けて ZIP でダウンロード」、使い方（`docs/specs/share-card.md`・`docs/specs/share-card-picture.md`） |
| `AnnounceText` | 「公開する」の欄の、ShareCard の次の「告知の文を作る」。PublishFold に URL の入力、短い文とくわしい文の直せる欄（`$radius-button`・枠線 `$color-gray-200`）、短い文の下に X の数え方の数（超えたら `$color-error-text`）、それぞれに `compact` のコピー（`docs/specs/announce-text.md`） |
| `PhonePanel` | 横の欄の「スマホで開く」の中身。中央に QR コード・URL・「URL をコピー」のアイコン（押すと 2 秒、チェックの印と「コピーしました」） |
| `UsageSummary` | 横の欄の「設定」の中身。Claude の使用量の金額（`$font-size-xl`・太字）と、トークン数の内訳 |
| `VersionHistory` | 横の欄の「前の内容に戻す」の中身。書き出した版の一覧（`$color-gray-100` の地・`$radius-control`）と「戻す」（`compact`）、戻している間の文・戻せなかった理由（`docs/specs/restore-version.md`） |

### 6.7 編集画面の部品

| 部品 | 内容 |
| --- | --- |
| `EditorOverlay` | LP・3D の編集画面。上の段の左に「閉じる」（白い面・`$size-touch` 角）と題名（`$font-size-lg`）、右に「元に戻す」「やり直す」（1 つの白い面）と、塗りの丸い「確定」（`docs/specs/editor-look.md`・`docs/specs/editor-undo.md`）。直す所がある間は、その左に「直す所を開く（N）」（`outline`）を出す。右の設定のいちばん下の「確定する前に直してください」では、直す所の名前を下線のボタン（`$color-error`・太字）、理由を続く文にする（`docs/specs/editor-open-errors.md`） |
| `EditorRow` | 編集画面の左の一覧の 1 行。選んだ行は地が `$color-tint`・文字が太字の `$color-tint-text` で、行の中の右に前へ・後ろへ・複製・削除のアイコンを出す（入らない幅では 2 段目）。キーでもできる操作の `title` にはキーを添える（`docs/specs/editor-selection-keys.md`）。シーンの項目は名前の左に印（18px） |
| `LpLayers` | LP の編集画面の左の一覧。部品を EditorRow で並べ、下に「足す部品」（`SamplePicker`。断りの文は、見本の文・写真・色が例であること）と、部品を足すボタンを置く。ボタンの代わりに出るアップロードの欄は、消えても高さを残す（`KeepHeight`）（`docs/specs/editor-part-picker.md`） |
| `PlacePicker` | 3D の編集画面（画像トラッキング）の「置き場所」のいちばん上の「かざす画像のどこに置くか」。`$size-touch` 角のます目（右の列が狭いときは幅だけ縮める）を縦横 3 つずつ（間隔 `$spacing-xs`）、枠線 `$color-gray-200`・角丸 `$radius-control` の枠の中に並べる。ます目は `$color-field` の地に `$spacing-sm` の点（`$color-gray-600`）。いまの場所は地が `$color-tint`、点が `$spacing-lg` の `$color-primary`（`docs/specs/part-place-picker.md`） |
| `LpCanvas` | LP の編集画面の中央。上に「スマホ」「PC」の切り替え（SwitchGroup）と、縮めているときの文（`$font-size-sm`・`$color-gray-600`）、下に選んだ画面の大きさの LP（枠線 `$color-gray-200`・角丸 `$radius-card`）を中央に出す（`docs/specs/editor-lp-widths.md`） |
| `LpInspector` | LP の編集画面の右の設定。文字が読みにくい色のときの知らせは、色の欄のすぐ下に、`$color-gray-100` の地・左に 3px の `$color-error` の線で出し、直すボタン（soft）を添える（`docs/specs/editor-lp-readable.md`）。背景の模様・見出しの飾り・ボタンの動きは `SamplePicker` で選び、断りの文は、見本の色が例であること（`docs/specs/lp-editor-style-samples.md`） |
| `LpThemePicker` | LP の編集画面の「見た目のセット」。セットの背景・文字の色・書体で名前（`$font-size-sm`）を書き、ボタンの色と角の見本を添えたボタン（高さ 44px 以上）を格子に並べる。季節・行事のセットは、その下の閉じた欄（FoldGroup）にしまい、いまのセットが中にあるときだけ開いて見せる。いまのセットは、2px の白の外に 2px の `$color-primary` の枠を付ける。キーのフォーカスは、その外に 2px の `$color-black` の枠（`docs/specs/editor-lp-theme.md`・`docs/specs/lp-season-themes.md`） |
| `LogoThemePicker` | LP の編集画面のいちばん上の「ロゴの色に合わせる」（LP にロゴがあるときだけ）。ロゴの色から作った配色を、`LpThemePicker` と同じボタンの格子で 1〜3 個出す。読み取り中・作れないときの文と案内は `$font-size-sm`・`$color-gray-600`。後から出る物で下の欄が動かないよう、ボタンが並びきる高さ（3 個分。2 列の幅なら 2 段）をいつも空けておく（`docs/specs/editor-logo-colors.md`） |
| `SceneHierarchy` | 3D の編集画面（360 度）の左の一覧。見出しの右に「足す」の印、オブジェクトとシーンの項目を EditorRow で並べる |
| `SceneView` | 3D の編集画面（360 度）の中央。上に視点と操作の切り替え（SwitchGroup）、下にビュー（`$radius-composer`） |
| `SteadyFrame` | 3D の編集画面の中央のページ（`SceneView` の「体験の視点」・`PartsView`）。枠線なし・`$radius-composer`・地は `$color-black`。設定を直すたびに組み直すページを下で開き、描き終えるまで（長くて 5 秒）前のページを上に残して、黒い画面を挟まない。「読み込み中」の印は出さない（`docs/specs/editor-steady-view.md`） |
| `SceneInspector` | 3D の編集画面（360 度）の右の設定。選んだ物の項目を EditFields と FoldGroup で出す。「機能」の周囲の演出は `SamplePicker` で選び、色と量の欄は `KeepHeight` で包んで見本の下に置く（`docs/specs/editor-ambient-picker.md`。`PartsInspector` と共有する）。「機能」の環境音・押したときの音・クリアの音は、選択欄の下の閉じた「〜を聞いて選ぶ」の中に、`SampleChoices` の「聞く」付きの格子（細い列でも 2 列）を置く。選ぶと出る添え書きは、見本の位置が動かないよう格子の下に出し、「なし」の間も場所を空けておく（`docs/specs/editor-sound-samples.md`・`docs/specs/ar360-tap-sound.md`・`docs/specs/find-game-clear-sound.md`） |
| `ScenePicker` | 3D の編集画面の「背景」の「用意した景色」。見本の画像（横:縦 2:1）の下に名前（`$font-size-sm`）を書いたボタンを格子に並べ、いまの景色は枠線（2px 相当）と文字を `$color-primary` にする（`docs/specs/scene-background.md`） |
| `FrontPicker` | 3D の編集画面（360 度）の「背景」の `FoldGroup`「正面の向きを変える」の中。360 度画像の見本（横:縦 2:1・角丸 `$radius-card`）を、正面が中央に来るように横へずらして出し、中央に `$color-primary` の縦線（2px。白で縁取る）と「正面」の印を重ねる。下に名前といまの向き（`$font-size-sm`）、つまみ（ブラウザの範囲の入力、高さ `$size-touch`、`$color-primary`）。動かす間は見本だけが動き、離すと設定が変わる（`docs/specs/background-front.md`） |
| `SamplePicker` | 編集画面の、名前の選択欄からも見本の絵からも選べる欄（`ShapePicker`・`LayoutPicker`・`MotionPicker`・`EntrancePicker`・`TapPicker` の中身と、`LpLayers` の「足す部品」、`LpInspector` の「背景の模様」「見出しの飾り」「ボタンの動き」、360 度・画像トラッキングの「機能」の「周囲の演出」、画像トラッキングの「機能」の「見つけたときの光」）。選択欄の下に、いま選んでいるものの絵（幅 64px まで・横:縦 2:1・角丸 `$radius-card`。絵の無いものは、同じ大きさの `$color-white` の地に `$color-primary` のアイコン。「なし」は `$color-white` の地だけ。飾りと動きの見本は、枠の幅が 100px 以下なら 75%、72px 以下なら 45%、40px 以下なら 30% に縮める）と「見本から選ぶ」と下向きの印（開くと上向き）を並べた `soft` のボタン。開くと、断りの文（`$font-size-sm`・`$color-gray-700`。いつも出す）の下に、見本の絵と名前を `SampleChoices` で格子（細い列でも 2 列）に並べる。押しても開いたままにする（閉じると列が動き、ダブルクリックの 2 回目が別のボタンに当たる） |
| `ShapePicker` | 3D の編集画面（360 度・画像トラッキング）の「形」。`SamplePicker` で、断りの文は見本の色のこと（`docs/specs/editor-shape-picker.md`） |
| `LayoutPicker` | 3D の編集画面（360 度）の「並べ方」。`SamplePicker` で、断りの文は絵の見方と、決めた場所が変わること。「個別に指定」は選択欄からだけ選べる。並べ方ごとに出入りする欄は、見本の下に置く（`docs/specs/editor-layout-picker.md`） |
| `MotionPicker` | 3D の編集画面の、360 度の「揺れ方」と画像トラッキングの「出た後の動き」。`SamplePicker` で、絵の代わりに、その揺れ方で動くプレゼント箱の印（`SampleChoices` の揺れ方の見本と同じ）を、ボタンの中（地は `$color-white`）と格子に出す。断りの文は、印の形と動きの幅が例であること。揺れ方で出入りする案内の文は `KeepHeight` で包んで見本の下に置く（`docs/specs/editor-motion-picker.md`） |
| `EntrancePicker` | 3D の編集画面の、360 度の「登場のしかた」と画像トラッキングの「登場の仕方」。`MotionPicker` と同じ形で、印は登場をくり返す（`SampleChoices` の登場の見本と同じ）。断りの文は、印の形と動く高さが例であること。本物の動きを確かめる場所の案内は `KeepHeight` で包んで見本の下に置く（`docs/specs/editor-entrance-picker.md`） |
| `TapPicker` | 3D の編集画面の「機能」の、360 度の「押したときの演出」と画像トラッキングの「タップの演出」。`EntrancePicker` と同じ形で、印は粒が弾ける（画像トラッキングは上から降る）のをくり返す（`SampleChoices` の押したときの演出の見本と同じ）。断りの文は、色と粒の量が例であることと、本物の色の決まり方。案内の文・タップの色の欄は `KeepHeight` で包んで見本の下に置く（`docs/specs/editor-tap-picker.md`） |
| `FireworkFields` | 3D の編集画面（360 度・画像トラッキング）の「機能」の「花火」。ON のときだけ、すぐ下に「花火の色」の選択欄を出し、「色を選ぶ」なら色の欄（`EditFields` の `ColorListFields`。1〜3 個）と、見えにくい色・確かめ方の文（`$font-size-sm`・`$color-gray-600`）を続ける（`docs/specs/firework-colors.md`） |
| `PhotoSample` | 3D の編集画面（360 度）の「体験中の UI」の「写真の枠」のすぐ下の、撮った写真の見本。`$color-gray-200` の地・角丸 `$radius-card`・余白 `$spacing-md` の中央に、見本の絵（幅 `$size-photo-sample` まで）と「撮った写真の見本（置いた物は写りません）」（`$font-size-sm`・`$color-gray-700`）を縦に並べる（`docs/specs/editor-photo-sample.md`） |
| `PalettePicker` | 3D の編集画面（360 度・画像トラッキング）の「配色」。色を変えられるものが無いときは案内の文だけを出す。名前（`$font-size-sm`）と色の見本（`$spacing-lg` 角・枠線 `$color-gray-200`）のボタンを縦に並べ、いまの配色は枠線と文字を `$color-primary` にする（`docs/specs/editor-palette.md`） |
| `SeasonPicker` | 3D の編集画面（360 度・画像トラッキング）の「季節・行事」。360 度では景色の絵と名前を `SampleChoices`（`narrow`）で 1 年の順に並べ、押すと景色・周囲の演出・環境音・物の色・写真の枠がまとめて変わる。画像トラッキングでは、周囲の演出の絵と付く色の帯を見本にし、周囲の演出・環境音・3D の形とタップの演出の色が変わる（`docs/specs/editor-part-season-sets.md`）。変わる物と、当てはまるときだけの断り（`$font-size-sm`・`$color-gray-600`）は見本の下に置く（`docs/specs/editor-season-sets.md`） |
| `AlignOthers` | 3D の編集画面（360 度）の、選んだ物の設定のいちばん下の「ほかの物にもそろえる」（FoldGroup。1 段。`docs/specs/editor-align-objects.md`）。中身の `AlignButtons` は `AlignParts` と共有する。項目名の小さな丸いボタン（`$font-size-sm`・枠線 `$color-gray-200`・間隔 `$spacing-sm`）を折り返して並べ、もうそろっている項目は ✓ を付けて枠線と文字を `$color-primary` にする。段に分けるときは、段の上に見出し（`$font-size-sm`・太字）を置き、段の間を `$spacing-md` にする。✓ の有無で行の数が変わっても上の見本がずれないよう、並びを `KeepHeight` で包む |
| `AlignParts` | 3D の編集画面（画像トラッキング）の、選んだ部品の設定のいちばん下の「ほかの部品にもそろえる」。`AlignOthers` の `AlignButtons` を「同じ種類」「種類を問わず」の 2 段に分ける（`docs/specs/editor-align-parts.md`） |
| `PartsHierarchy` | 3D の編集画面（画像トラッキング）の左の一覧。部品とシーンの項目を EditorRow で並べ、種類ごとの「足す」を置く |
| `PartsView` | 3D の編集画面（画像トラッキング）の中央。上に操作の切り替え（SwitchGroup）と「再生」、下にページ（`$radius-composer`） |
| `PartsInspector` | 3D の編集画面（画像トラッキング）の右の設定。作りは SceneInspector と同じ |
| `InfoFields` | 編集画面の、押すと出る説明の欄（見出し・本文・写真）。360 度と画像トラッキングの右の設定で共有する（`docs/specs/part-tap-info.md`・`docs/specs/ar360-tap-info.md`・`docs/specs/info-photo.md`） |
| `ImagePicker` | 編集画面の、画像を選ぶ欄。選択欄と「新しくアップロード」（soft）の下の段に、ロゴ・ロゴの並び・画像・キャラクターの欄だけ「背景を透明にする」（soft）を出す。透明にした直後は「元の画像に戻す」と「囲まれた所も透明にする」に替わる（`docs/specs/image-cutout.md`） |
| `MediaPicker` | 編集画面の、動画・声を選ぶ欄。作りは ImagePicker と同じ（選択欄と「新しくアップロード」） |

## 7. 振る舞いのパターン

- 通信中は、操作したボタンを `disabled` にし、待ち状態を文言で示す。失敗したら待ち状態から必ず抜け、`role="alert"` でエラーを出す（`.claude/rules/frontend.md`）
- エラーは、起きた操作のすぐ近くに出す。画面の外に出ていたら、見える所まで動かす
- 0 件のときは、空の枠を出さずに欄ごと消すか、次にすることを 1 文で出す
- コピーなどの小さい成功は、押したボタンの印と文を 2 秒だけ変えて知らせる。別の知らせを重ねない
- 直した内容が消える操作だけ、確かめる。元に戻せる操作では聞かない

## 8. レスポンシブ

- ブレークポイント: `$breakpoint-mobile`（768px）未満をモバイルとして扱う
- モバイルでは列を縦に並べ、横の欄は画面いっぱいに出す。編集画面は狭い画面では使えないことを文で伝える
- 375px と 1280px の両方で、はみ出し・重なり・文の切れが無いことを確かめる

## 9. Do's and Don'ts

- Do: 機能を足す前に、「毎回使うか」と「アイコンで伝わるか」を決める（1 章の 2 つの原則）
- Do: 6.1 で部品を選んでから作る。トークンが足りなければ、この文書とトークンに足してから使う
- Do: 画面を変えたら、アーティファクト「画面の改善案」の同じ画面も直す
- Don't: ある部品の `.module.scss` を写して、別の部品に同じ見た目を作る
- Don't: 種類の名前から見た目を推し量る（`secondary` は黒い塗り）。6.2 の表を見る
- Don't: 1 つのまとまりに、塗りの青いボタンを 2 つ並べる
- Don't: たまにしか使わない機能のボタンを、最初に見える範囲に足す
- Don't: 文字だけのボタンの列を増やす
