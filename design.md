# design.md

chat-ar-generator の UI デザイン仕様。UI を作る・直すときは、この文書とトークンの値だけを使う。

**いまは雛形**。デザインが決まったら、各章を埋め、`src/styles/_variables.scss` のトークンを差し替える。

- トークンの実体は `src/styles/_variables.scss`。**色・サイズの生値を書いてよいのはこのファイルだけ**（`pnpm lint` が他の `.scss` / `.tsx` の生の色を検出して落とす）
- 長さは `rem()` で包む（`rem(16px)` → `1rem`）
- この文書とトークンファイルが食い違ったら、勝手にどちらかへ合わせず、どちらが正かを確認してから両方を揃える
- 仕様にない色・サイズ・コンポーネントが必要になったら、先にこの文書とトークンへ追加してから使う

目次: 1 テーマ / 2 色 / 3 タイポグラフィ / 4 寸法のトークン / 5 レイアウト / 6 コンポーネント / 7 振る舞いのパターン / 8 レスポンシブ / 9 Do's and Don'ts

---

## 1. ビジュアルテーマ

未定。

- ダークモードには対応しない。OS がダークモードでもライトの配色で出す（`src/app/globals.scss` の `:root` で `color-scheme: light`）。A2UI は `:root` に `color-scheme: light dark` を付けるので、これを外すと A2UI の文字と入力欄が暗くなる
- ただし iframe（プレビュー・編集画面の生成ページ）は `color-scheme: light dark` にして、生成ページを本物と同じく OS の配色で出す（`src/app/globals.scss`）。親の color-scheme を iframe の中の `prefers-color-scheme` に反映するブラウザがあるため
- A2UI の部品の今の見た目（余白・色）は、A2UI のテーマの変数で決まり、ソースの `var()` の最後の既定値とは違う。案を出す前に画面で測る（例: 選択肢のチップの A2UI の既定は、間隔 2px・内側の余白 上下 4px・左右 8px・背景 薄い灰。このアプリでは間隔だけを `$spacing-sm` に変えている）

## 2. カラーパレットと役割

雛形の仮置き（`src/styles/_variables.scss`）。

| トークン          | 用途                         |
| ----------------- | ---------------------------- |
| `$color-primary`  | プライマリアクション、選択肢のチップの hover の枠線 |
| `$color-white`    | カードの背景、ボタンの文字   |
| `$color-page`     | トップページ・作成画面・編集画面の背景 |
| `$color-tint`     | 主役の入力欄の囲み、色のついた地の上の hover |
| `$color-tint-text` | `$color-tint`・`$color-page` の上の見出しとボタンの文字 |
| `$color-field`    | 編集画面の入力欄・選択欄の地 |
| `$color-gray-100` | ページの背景、選択肢のチップの hover の背景 |
| `$color-gray-200` | 区切り線、カードの枠         |
| `$color-gray-600` | 補足の文字、ラベル           |
| `$color-gray-700` | 色のついた地（`$color-page`）や小さい文字の補足 |
| `$color-black`    | 本文の文字                   |
| `$color-success`  | 正常・成功                   |
| `$color-error`    | エラー                       |
| `$color-error-text` | `$color-page` の上のエラーの文字（`$color-error` では読みにくい） |

## 3. タイポグラフィ

雛形の仮置き: `$font-family`、`$font-size-sm` / `base` / `input`（チャットの入力欄。これより小さいと iPhone が打つときに拡大する）/ `lg`（画面の中の見出し・主役の入力欄） / `xl`、`$font-weight-normal` / `bold`、`$line-height-base`。

## 4. 寸法のトークン

雛形の仮置き: 余白 `$spacing-xs`〜`$spacing-3xl`（`3xl` は画面の中の欄どうしの間）、角丸 `$radius-button` / `$radius-card` / `$radius-control`（印のボタン）/ `$radius-tile`（枠線の無いカード）/ `$radius-composer`（主役の入力欄）/ `$radius-pill`（高さ `$size-touch` の丸いボタン）、マスコットのアイコン `$size-mascot`、一覧の見本の画像 `$size-thumbnail-width` × `$size-thumbnail-height`、選択肢の色の見本の高さ `$size-color-sample`、アイコン `$size-icon`、アイコンだけのボタン `$size-icon-button`、一覧の行の中のアイコンのボタン `$size-row-action`、指で押すボタンの高さ `$size-touch`、主役の入力欄の囲みの太さ `$size-composer-frame`、横の欄の幅 `$size-side-panel`。影は `$shadow-raised`（絵の上に浮かせるボタン）と `$shadow-panel`（横の欄）。

## 5. レイアウト

- トップ: 地は `$color-page`、中身は幅 880px まで。上からロゴ・入力欄（IdeaForm）・つづきから・例から始める（`docs/specs/top-page-look.md`）
- 作成画面: 地は `$color-page`。毎回使うもの（会話・入力欄・プレビュー）だけを出し、たまに使うものは、押すと右に重なる横の欄（SidePanel）にしまう（`docs/specs/create-screen-look.md`）
- 編集画面: 地は `$color-page`。左の一覧と右の設定は白い角丸（`$radius-composer`）、中央は切り替えの行とビュー。選んだ物に効くボタンは一覧の選んだ行の中（EditorRow）に、たまに直す設定は開閉する欄（FoldGroup）にしまう（`docs/specs/editor-look.md`）。右の設定の中身の幅は、最小の画面（768px）で約 145px（スクロールバーが場所を取る環境では約 130px）になるので、横に並べるものは縮めるか折り返す

## 6. コンポーネント

| コンポーネント | 場所                          | 状態                                   |
| -------------- | ----------------------------- | -------------------------------------- |
| Button         | `src/components/Button/`      | 雛形。`primary`（塗り・`$color-primary`）/ `secondary`（塗り・`$color-black`）/ `outline`（枠線と文字が `$color-primary`・地は `$color-white`。塗りのボタンのとなりの、控えめな選択肢）/ `soft`（地は `$color-tint`・文字は `$color-tint-text`・角丸 `$radius-control`。編集画面の白い面の中の「足す」など）の 4 種類 |
| IconButton     | `src/components/IconButton/`  | 形で伝わる操作の、アイコンだけのボタン（`$size-icon-button` 角・アイコン `$size-icon`）。`plain`（白い地・枠線 `$color-gray-200`）/ `primary`（塗り・`$color-primary`）/ `ghost`（枠も地も無い・`$size-row-action` 角。白い面の見出しの行など）の 3 種類。`label` を読み上げと吹き出しに出す。アイコンは Lucide（`lucide-react`）だけを使い、記号の文字（✎ など）で代用しない。アイコンだけ・アイコンと文字・文字のままの分け方は `docs/specs/icon-buttons.md` |
| ProjectList    | `src/components/ProjectList/` | トップの中身。入力欄（IdeaForm。中に枠の無い「質問に答えながら作る」）、つづきから、例（ExamplePicker）を縦に並べる。つづきからは白いカード（`$radius-tile`）を 2 列（モバイルは 1 列）で新しい 6 件まで出し、残りは「すべて見る（N 件）」にしまう。0 件なら欄ごと出さない。カードは左に見本の画像（ProjectThumbnail）、中に名前と、種類・書き出しの状態（書き出し済みはチェックの印と `$color-success`）・日時（`$font-size-sm`・`$color-gray-700`）、右に「AR ページを開く」「これを元に作る」のアイコン（`$size-row-action` 角）（`docs/specs/top-page-look.md`・`docs/specs/project-list-status.md`・`docs/specs/duplicate-project.md`） |
| ProjectThumbnail | `src/components/ProjectThumbnail/` | 一覧の行の見本の画像（96×64・角丸 `$radius-button`・地は `$color-gray-200`）。360 度の背景は枠いっぱい、かざす画像は全体を入れる。画像が無い・読めないときは地だけ（`docs/specs/project-list-thumbnail.md`） |
| Logo           | `src/components/Logo/`        | トップの「Chat de AR」のロゴ（幅 460px まで）。画像が読めないときは代わりの文を太字で出す（`docs/specs/top-page-look.md`） |
| IdeaForm       | `src/components/IdeaForm/`    | トップの主役の「作りたいものを書いて始める」。`$color-tint` の囲みに見出し（ラベルを兼ねる）、その中の白い面（`$radius-composer`）に枠の無い 3 行の入力欄と、右下に塗りの「作る」（上向き矢印の印）。打っている間は白い面に 2px の `$color-primary` の枠を出す（`docs/specs/start-from-idea.md`・`docs/specs/top-page-look.md`） |
| ExamplePicker  | `src/components/ExamplePicker/` | トップの「例から始める」。絵（8:5）・名前（太字）・使いみち（`$font-size-sm`・`$color-gray-700`）の、枠線の無い白いカード（`$radius-tile`）を 3 列（モバイルは 2 列）で並べる。hover は背景 `$color-tint`。絵は `public/examples/`（`docs/specs/start-from-example.md`） |
| ChatScreen | `src/components/ChatScreen/` | 左に白い角丸（`$radius-composer`）のチャット、右にプレビュー（モバイルは縦に並べる）。見出しの行に、一覧へ戻る・題名・「前の内容に戻す」「設定」「チャットをたたむ」のアイコン（`ghost`）。AI の発言は枠の無い文、ユーザーの発言は塗りの吹き出し（`$radius-tile`、右下だけ `$radius-button`）。入力欄は IdeaForm と同じ `$color-tint` の囲みで、左下に「画像を添付」、右下に丸い「送信」。書き出し直した発言の下に、変わった所を `$font-size-sm`・`$color-gray-700` で、発言の左端にそろえて出す（`docs/specs/create-screen-look.md`・`docs/specs/chat-change-summary.md`） |
| NextRequests | `src/components/NextRequests/` | チャットの入力欄の上の「次に頼めること」（見出しは読み上げだけ）。案の丸いボタン（`$font-size-sm`・枠線 `$color-gray-200`・背景 `$color-white`・間隔 `$spacing-sm`、hover は背景 `$color-gray-100`・枠線 `$color-primary`）を 4 つまでと、続けて「ほかの案」のアイコン（`docs/specs/next-requests.md`） |
| PastedImage    | `src/components/PastedImage/` | チャットの入力欄の上の、貼り付けた画像の確認。見本（`$size-thumbnail-width` × `$size-thumbnail-height`・全体を入れる）の右に「この画像を送る」（塗り）と「やめる」（枠線）。枠線 `$color-gray-200`・角丸 `$radius-card`。ファイルをドラッグしている間の案内は ChatScreen が画面全体に重ね、中央に `$color-primary` の点線の枠で出す（`docs/specs/chat-drop-paste-image.md`） |
| QuestionCard   | `src/components/QuestionCard/` | Claude の質問を A2UI（basic カタログ v1.0）で描く。A2UI の部品の見た目は A2UI の既定のまま。ただし選択肢のチップは、間隔を `$spacing-sm`、選択していないチップの hover を背景 `$color-gray-100`・枠線 `$color-primary` にする（`docs/specs/choice-chip-style.md`）。AR ページを書き出した後の質問には、「送信」の下に A2UI の既定のボタン（枠線つき）で「残りはお任せで仕上げる」を出す（`docs/specs/chat-leave-rest.md`） |
| SampleChoices  | `src/components/SampleChoices/` | 質問カードの、見本を見て選ぶ選択肢。型・景色・形・周囲の演出・LP の背景の模様の画像（横:縦 2:1。`docs/specs/preset-choice-samples.md`・`docs/specs/scene-choice-samples.md`・`docs/specs/shape-choice-samples.md`・`docs/specs/ambient-choice-samples.md`・`docs/specs/pattern-choice-samples.md`）か、色の帯（高さ `$size-color-sample`・枠線 `$color-gray-200`・色の数で等分。`docs/specs/color-choice-samples.md`）か、LP の小さな見本（横:縦 2:1・枠線 `$color-gray-200`。セットの背景・書体の「タイトル」とボタン。`docs/specs/look-choice-samples.md`）の下に文（`$font-size-sm`）を書いたボタンを格子（間隔 `$spacing-sm`）に並べ、選んだものは枠線（2px 相当）と文字を `$color-primary` にする。見本の無い選択肢は文だけ。hover はチップと同じ。キーのフォーカスは外に 2px の `$color-black` の枠 |
| Mascot         | `src/components/Mascot/`      | AI の話し手のマスコット（`$size-mascot` の丸いアイコン。表情は 通常 / 考え中 / ウィンク）。画像は `public/mascot/`。チャット画面だけで使う（`docs/specs/chat-mascot.md`） |
| EditorOverlay  | `src/components/EditorOverlay/` | LP・3D の編集画面。上の段の左に「閉じる」（白い面・`$size-touch` 角）と題名（`$font-size-lg`）、右に「元に戻す」「やり直す」（1 つの白い面）と、塗りの丸い「確定」（`docs/specs/editor-look.md`・`docs/specs/editor-undo.md`）。直す所がある間は、その左に「直す所を開く（N）」（`outline`）を出す。右の設定のいちばん下の「確定する前に直してください」では、直す所の名前を下線のボタン（`$color-error`・太字）、理由を続く文にする（`docs/specs/editor-open-errors.md`） |
| EditorRow      | `src/components/EditorRow/`   | 編集画面の左の一覧の 1 行。選んだ行は地が `$color-tint`・文字が太字の `$color-tint-text` で、行の中の右に前へ・後ろへ・複製・削除のアイコンを出す（入らない幅では 2 段目）。キーでもできる操作の `title` にはキーを添える（`docs/specs/editor-selection-keys.md`）。シーンの項目は名前の左に印（18px） |
| FoldGroup      | `src/components/FoldGroup/`   | 編集画面の右の設定の、開閉する欄。上に `$color-gray-200` の線、太字の名前と右端に下向きの印（開くと上向き）。中に誤りがある間は開いたまま |
| SwitchGroup    | `src/components/SwitchGroup/` | どれか 1 つを選ぶ切り替え（プレビュー・操作・視点・画面の大きさ）。`$color-tint` の帯の中で、選んだものだけ白い地・`$color-primary` |
| EditFields     | `src/components/EditFields/`  | 編集画面の入力欄。枠の無い `$color-field` の地（高さ `$size-row-action`・角丸 `$radius-control`）で、誤りのあるときだけ `$color-error` の枠と理由。選択欄の右に下向きの印。色を消すなどのボタンは入力欄の右（細い列では次の段の右端） |
| ImagePicker    | `src/components/ImagePicker/` | 編集画面の、画像を選ぶ欄。選択欄と「新しくアップロード」（soft）の下の段に、ロゴ・画像・キャラクターの欄だけ「背景を透明にする」（soft）を出す。透明にした直後は「元の画像に戻す」と「囲まれた所も透明にする」に替わる（`docs/specs/image-cutout.md`） |
| AlignOthers    | `src/components/AlignOthers/` | 3D の編集画面（360 度）の、選んだ物の設定のいちばん下の「ほかの物にもそろえる」（FoldGroup）。項目名の小さな丸いボタン（`$font-size-sm`・枠線 `$color-gray-200`・間隔 `$spacing-sm`）を折り返して並べ、もうそろっている項目は ✓ を付けて枠線と文字を `$color-primary` にする（`docs/specs/editor-align-objects.md`） |
| PalettePicker  | `src/components/PalettePicker/` | 3D の編集画面（360 度・画像トラッキング）の「配色」。色を変えられるものが無いときは案内の文だけを出す。名前（`$font-size-sm`）と色の見本（`$spacing-lg` 角・枠線 `$color-gray-200`）のボタンを縦に並べ、いまの配色は枠線と文字を `$color-primary` にする（`docs/specs/editor-palette.md`） |
| ShapePicker    | `src/components/ShapePicker/` | 3D の編集画面（360 度・画像トラッキング）の「形」。選択欄の下に、いまの形の絵（64×32・角丸 `$radius-card`）と「見本から選ぶ」と下向きの印（開くと上向き）を並べた soft のボタン。開くと、見本の色の断り（`$font-size-sm`・`$color-gray-600`）の下に、見本の画像（横:縦 2:1）と名前（`$font-size-sm`）のボタンを格子（間隔 `$spacing-sm`。細い列でも 2 列）に並べ、いまの形は ScenePicker と同じく枠線（2px 相当）と文字を `$color-primary` にする（`docs/specs/editor-shape-picker.md`） |
| PlacePicker    | `src/components/PlacePicker/` | 3D の編集画面（画像トラッキング）の「置き場所」のいちばん上の「かざす画像のどこに置くか」。`$size-touch` 角のます目（右の列が狭いときは幅だけ縮める）を縦横 3 つずつ（間隔 `$spacing-xs`）、枠線 `$color-gray-200`・角丸 `$radius-control` の枠の中に並べる。ます目は `$color-field` の地に `$spacing-sm` の点（`$color-gray-600`）。いまの場所は地が `$color-tint`、点が `$spacing-lg` の `$color-primary`（`docs/specs/part-place-picker.md`） |
| LpCanvas       | `src/components/LpCanvas/`    | LP の編集画面の中央。上に「スマホ」「PC」の切り替え（SwitchGroup）と、縮めているときの文（`$font-size-sm`・`$color-gray-600`）、下に選んだ画面の大きさの LP（枠線 `$color-gray-200`・角丸 `$radius-card`）を中央に出す（`docs/specs/editor-lp-widths.md`） |
| LpInspector    | `src/components/LpInspector/` | LP の編集画面の右の設定。文字が読みにくい色のときの知らせは、色の欄のすぐ下に、`$color-gray-100` の地・左に 3px の `$color-error` の線で出し、直すボタン（soft）を添える（`docs/specs/editor-lp-readable.md`） |
| LpThemePicker  | `src/components/LpThemePicker/` | LP の編集画面の「見た目のセット」。セットの背景・文字の色・書体で名前（`$font-size-sm`）を書き、ボタンの色と角の見本を添えたボタン（高さ 44px 以上）を格子に並べる。いまのセットは、2px の白の外に 2px の `$color-primary` の枠を付ける。キーのフォーカスは、その外に 2px の `$color-black` の枠（`docs/specs/editor-lp-theme.md`） |
| ScenePicker    | `src/components/ScenePicker/` | 3D の編集画面の「背景」の「用意した景色」。見本の画像（横:縦 2:1）の下に名前（`$font-size-sm`）を書いたボタンを格子に並べ、いまの景色は枠線（2px 相当）と文字を `$color-primary` にする（`docs/specs/scene-background.md`） |
| PreviewPanel | `src/components/PreviewPanel/` | 生成ページの iframe（枠線なし・`$radius-composer`）を 2 つまで並べ、右上に編集の鉛筆（`$size-touch` 角・`$shadow-raised`）。上の行の左に切り替え（`$color-tint` の帯の中で、選んだものだけ白い地・`$color-primary`）、右に「スマホで開く」のアイコンと、塗りの丸い「公開する」。モバイルは 1 つずつ（`docs/specs/create-screen-look.md`） |
| SidePanel | `src/components/SidePanel/` | たまに使うものをしまう、画面の右に重ねる白い欄（幅 `$size-side-panel`・`$radius-composer`・`$shadow-panel`。モバイルは画面いっぱい）。上の行に見出し（`$font-size-lg`）と「閉じる」。後ろは暗くせず、使える（`docs/specs/create-screen-look.md`） |
| PublishPanel | `src/components/PublishPanel/` | 横の欄の「公開する」の中身。塗りの「ZIP でダウンロード」と注意の文、その下に PrintQr・EmbedCode・ShareCard |
| PhonePanel | `src/components/PhonePanel/` | 横の欄の「スマホで開く」の中身。中央に QR コード・URL・「URL をコピー」のアイコン（押すと 2 秒、チェックの印と「コピーしました」） |
| UsageSummary | `src/components/UsageSummary/` | 横の欄の「設定」の中身。Claude の使用量の金額（`$font-size-xl`・太字）と、トークン数の内訳 |
| PageTexts | `src/components/PageTexts/` | 「公開する」の欄のいちばん上の「公開の前に、文を確かめる」。開閉する欄に枠線の「全部の文をコピー」と、まとまりごとの文の一覧。仮の文かもしれない文は `$color-error-text` の枠と「仮の文かもしれません」、見出しの横に数（`docs/specs/publish-text-check.md`） |
| PrintQr | `src/components/PrintQr/` | 「公開する」の欄の「印刷用の QR コードを作る」。開閉する欄に URL の入力・QR コード・PNG と SVG の保存 |
| VersionHistory | `src/components/VersionHistory/` | 横の欄の「前の内容に戻す」の中身。書き出した版の一覧（`$color-gray-100` の地・`$radius-control`）と「戻す」（枠線のボタン）、戻している間の文・戻せなかった理由（`docs/specs/restore-version.md`） |
| PrintPoster    | `src/components/PrintPoster/` | PrintQr で QR コードを作った後、同じ欄の下に出す「ポスター・カード・卓上 POP・SNS の画像」。区切り線 `$color-gray-200` の下に見出し・案内の文の入力、絵を入れるチェック、塗りの「ポスターを作る」「配るカードを作る」「卓上 POP を作る」「SNS の画像を作る」（同格）、作った物ごとに見本（幅 240px）と PNG の保存（`docs/specs/print-poster.md`・`docs/specs/print-poster-picture.md`・`docs/specs/print-cards.md`・`docs/specs/print-pop.md`・`docs/specs/sns-post-image.md`） |
| EmbedCode      | `src/components/EmbedCode/`   | 「公開する」の欄の、PrintQr の次の「サイトに埋め込むコードを作る」。開閉する欄に URL の入力・高さの選択、作ったコード（読み取り専用・等幅）、枠線の「コードをコピー」、使い方（`docs/specs/embed-code.md`） |
| ShareCard      | `src/components/ShareCard/`   | 「公開する」の欄の、EmbedCode の次の「リンクを送ったときのカードを付ける」。開閉する欄に URL の入力、絵を入れるチェック、カードの見本（幅いっぱい、最大 360px）、枠線の「カードを付けて ZIP でダウンロード」、使い方（`docs/specs/share-card.md`・`docs/specs/share-card-picture.md`） |

## 7. 振る舞いのパターン

- 通信中は、操作したボタンを `disabled` にし、待ち状態を文言で示す。失敗したら待ち状態から必ず抜け、`role="alert"` でエラーを出す（`.claude/rules/frontend.md`）

## 8. レスポンシブ

- ブレークポイント: `$breakpoint-mobile`（768px）未満をモバイルとして扱う

## 9. Do's and Don'ts

- Do: トークンを使う。足りなければこの文書とトークンに足してから使う
- Don't: `.scss` / `.tsx` に色の生値を書く
