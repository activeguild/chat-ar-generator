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
| [ar360-chat-generator.md](./ar360-chat-generator.md) | チャットで 360 度 AR ページを作る（プリセット・周囲の演出・撮影ボタン・クリアのメッセージ・雲と虹を含む） | 確定 |
| [scene-background.md](./scene-background.md) | ヒアリングの答えに合う 360 度画像（用意した景色）を選んで、背景にする（360 度） | 確定 |
| [start-from-example.md](./start-from-example.md) | 用途別の例を選んで、動く AR ができた状態から作り始める（360 度） | 確定 |
| [start-from-image-example.md](./start-from-image-example.md) | 見本のかざす画像つきの例を選んで、動く AR ができた状態から作り始める（画像トラッキング） | 確定 |
| [editor-undo.md](./editor-undo.md) | 編集画面（LP・3D）で、直した内容を元に戻す・やり直す | 確定 |
| [editor-duplicate.md](./editor-duplicate.md) | 編集画面（LP・3D）で、選んだ物・部品を複製する | 確定 |
| [editor-arrow-keys.md](./editor-arrow-keys.md) | 3D の編集画面（360 度）で、選んだ物を矢印キーで少しずつ動かす | 確定 |
| [editor-selection-keys.md](./editor-selection-keys.md) | 編集画面（LP・3D）で、選んだ物・部品をキーで消す・複製する | 確定 |
| [editor-open-errors.md](./editor-open-errors.md) | 編集画面（LP・3D）で確定できないとき、直す所をすぐ開けるようにする | 確定 |
| [editor-palette.md](./editor-palette.md) | 3D の編集画面で、配色を選んで物の色をまとめて変える（360 度・画像トラッキング） | 確定 |
| [editor-sky-set.md](./editor-sky-set.md) | 3D の編集画面（360 度）で、空のセットを選んで自動生成の背景の雰囲気をまとめて変える | 廃止 |
| [editor-lp-theme.md](./editor-lp-theme.md) | LP の編集画面で、見た目のセットを選んで雰囲気をまとめて変える（360 度・画像トラッキング） | 確定 |
| [ambient-butterfly.md](./ambient-butterfly.md) | 周囲の演出に、羽ばたいて舞う蝶を足す（360 度・画像トラッキング） | 確定 |
| [tap-hearts-stars.md](./tap-hearts-stars.md) | 画像トラッキングで画面を押すと、画像の上からハートや星が降るようにする | 確定 |
| [ambient-lantern.md](./ambient-lantern.md) | 周囲の演出に、空へ昇るランタンを足す（360 度・画像トラッキング） | 確定 |
| [publish-text-check.md](./publish-text-check.md) | 公開の前に、AR ページに出る文をまとめて確かめ、コピーする（360 度・画像トラッキング） | 確定 |
| [ar-zip-download.md](./ar-zip-download.md) | 生成した AR ページを ZIP でダウンロードする（置き方の説明 `README.txt` を含む） | 確定 |
| [print-qr-code.md](./print-qr-code.md) | AR ページを置いた先の URL から、印刷用の QR コード（PNG・SVG）を作る | 確定 |
| [qr-logo.md](./qr-logo.md) | 印刷用の QR コードと、ポスター・カードなどの QR コードの真ん中に、LP のロゴを入れる（360 度・画像トラッキング） | 確定 |
| [print-poster.md](./print-poster.md) | 印刷用の QR コードに見出しと案内を入れた、A4 のポスター（PNG）を作る | 確定 |
| [print-poster-picture.md](./print-poster-picture.md) | 印刷するポスターに、背景の景色・かざす画像を入れる（360 度・画像トラッキング） | 確定 |
| [print-cards.md](./print-cards.md) | 印刷用の QR コードから、名刺サイズの配るカード（A4 に 10 枚。PNG）を作る | 確定 |
| [print-stickers.md](./print-stickers.md) | 印刷用の QR コードから、商品やテーブルに貼る 6 cm 角のシール（A4 に 12 枚。PNG）を作る | 確定 |
| [print-pop.md](./print-pop.md) | 印刷用の QR コードから、折って立てる卓上 POP（A4 の PNG）を作る | 確定 |
| [sns-post-image.md](./sns-post-image.md) | QR コードと AR の絵の入った、SNS に投稿できる告知の画像（PNG）を作る（360 度・画像トラッキング） | 確定 |
| [announce-text.md](./announce-text.md) | AR ページの内容から、SNS・LINE・メールに貼る告知の文を作ってコピーする（360 度・画像トラッキング） | 確定 |
| [wide-screen-image.md](./wide-screen-image.md) | 店頭のテレビや会場のスクリーンに出せる、横長 16:9 の告知の画像（PNG）を作る（360 度・画像トラッキング） | 確定 |
| [sns-story-image.md](./sns-story-image.md) | ストーリーズや縦型の画面に出せる、縦長 9:16 の告知の画像（PNG）を作る（360 度・画像トラッキング） | 確定 |
| [readable-url.md](./readable-url.md) | ポスター・SNS・横長の画像に入る URL を、日本語のまま読める形で書く（360 度・画像トラッキング） | 確定 |
| [embed-code.md](./embed-code.md) | AR ページを置いた先の URL から、自分のサイトに埋め込むコード（iframe）を作る | 確定 |
| [chat-change-summary.md](./chat-change-summary.md) | Claude が書き出し直すたびに、前の内容から変わった所をチャットに出す | 確定 |
| [next-requests.md](./next-requests.md) | 書き出した後のチャットに、次に頼めること（まだ使っていない機能）を出す | 確定 |
| [ar360-object-glow.md](./ar360-object-glow.md) | 360 度のオブジェクトを光らせる（発光と光の輪） | 確定 |
| [ar360-object-orbit.md](./ar360-object-orbit.md) | 360 度のオブジェクトを、体験する人の周りを回らせる | 確定 |
| [ar360-object-entrance.md](./ar360-object-entrance.md) | 360 度の体験を始めたとき、オブジェクトを正面から順に登場させる | 確定 |
| [ar360-spiral-layout.md](./ar360-spiral-layout.md) | 360 度のオブジェクトを、らせんに並べる | 確定 |
| [animal-shapes.md](./animal-shapes.md) | オブジェクトの形に、魚と鳥を足す（360 度・画像トラッキング） | 確定 |
| [balloon-shape.md](./balloon-shape.md) | オブジェクトの形に、風船を足す（360 度・画像トラッキング） | 確定 |
| [gift-shape.md](./gift-shape.md) | オブジェクトの形に、プレゼント箱を足す（360 度・画像トラッキング） | 確定 |
| [christmas-tree-shape.md](./christmas-tree-shape.md) | オブジェクトの形に、クリスマスツリーを足す（360 度・画像トラッキング） | 確定 |
| [daruma-shape.md](./daruma-shape.md) | オブジェクトの形に、だるまを足す（360 度・画像トラッキング） | 確定 |
| [ar360-smooth-on-slow-device.md](./ar360-smooth-on-slow-device.md) | 描画が重い端末では、360 度の体験の動きをなめらかに保つ | 確定 |
| [ar360-unsupported-device.md](./ar360-unsupported-device.md) | 360 度 AR で 3D を準備できない端末に、理由を出す | 確定 |
| [cake-shape.md](./cake-shape.md) | オブジェクトの形に、ケーキを足す（360 度・画像トラッキング） | 確定 |
| [ar360-entrance-style.md](./ar360-entrance-style.md) | 360 度のオブジェクトの登場のしかた（降ってくる・浮き上がるなど）を選べるようにする | 確定 |
| [ar360-tap-burst.md](./ar360-tap-burst.md) | 360 度のオブジェクトを押したときに、紙吹雪やハートを弾けさせる | 確定 |
| [ar360-tap-petals-notes.md](./ar360-tap-petals-notes.md) | 360 度の物を押したときに、桜の花びらや音符も弾けさせられるようにする | 確定 |
| [sea-background.md](./sea-background.md) | 自動生成の背景の地面を、海にする | 廃止 |
| [city-background.md](./city-background.md) | 自動生成の背景の山並みを、街並みにする | 廃止 |
| [ar-keep-screen-awake.md](./ar-keep-screen-awake.md) | AR の体験中は、スマホの画面を暗くしない・ロックしない（360 度・画像トラッキング） | 確定 |
| [ar360-camera-retry.md](./ar360-camera-retry.md) | 360 度の体験で、カメラを断った後にもう一度カメラを試せるようにする | 廃止 |
| [find-game-found-mark.md](./find-game-found-mark.md) | 見つけるゲームで、見つけた物のラベルに ✓ の印を付ける | 確定 |
| [find-game-replay.md](./find-game-replay.md) | 見つけるゲームを、ページを開き直さずにもう一度遊べるようにする | 確定 |
| [find-game-clear-photo.md](./find-game-clear-photo.md) | 見つけるゲームのクリアのカードから、そのまま記念写真を撮れるようにする（360 度） | 確定 |
| [find-game-clear-share.md](./find-game-clear-share.md) | 見つけるゲームのクリアのカードから、友だちに体験を送れるようにする（360 度） | 確定 |
| [find-game-clear-landscape.md](./find-game-clear-landscape.md) | スマホを横に持って遊んでも、クリアのカードの文とボタンが切れないようにする（360 度） | 確定 |
| [find-game-clear-code.md](./find-game-clear-code.md) | 見つけるゲームのクリアのカードに、クーポンコード・合言葉を出してコピーできるようにする（360 度） | 確定 |
| [find-game-decoy.md](./find-game-decoy.md) | 見つけるゲームに、はずれの物を混ぜる（360 度） | 確定 |
| [find-game-order.md](./find-game-order.md) | 見つけるゲームを、決めた順番で進められるようにする（360 度） | 確定 |
| [find-game-hint.md](./find-game-hint.md) | 見つけるゲームで、しばらく見つからないとき、残りの物の向きのヒントを出す（360 度） | 確定 |
| [find-game-info.md](./find-game-info.md) | 見つけるゲームで、物を見つけたとき（はずれを押したとき）に、その物の説明が出るようにする（360 度） | 確定 |
| [lp-share-button.md](./lp-share-button.md) | LP に、AR ページを共有するボタンを置く（360 度・画像トラッキング） | 確定 |
| [part-appear.md](./part-appear.md) | 画像トラッキングの部品の登場の仕方に、起き上がる・手前から落ちてくる・回りながら現れるを足す | 確定 |
| [part-tap-info.md](./part-tap-info.md) | 画像トラッキングで、置いた物を押すと説明が出るようにする | 確定 |
| [info-tour.md](./info-tour.md) | 「押すと出る説明」を、前へ・次へで順に読み進められるようにする（360 度・画像トラッキング） | 確定 |
| [lp-target-on-pc.md](./lp-target-on-pc.md) | PC で画像トラッキングのページを開いた人に、かざす画像を画面に出す | 確定 |
| [lp-open-on-phone.md](./lp-open-on-phone.md) | PC で AR ページを開いた人に、スマホで開くための QR コードを出す（360 度・画像トラッキング） | 確定 |
| [photo-caption.md](./photo-caption.md) | 撮影ボタンの写真に、文字の帯を入れる | 確定 |
| [photo-frame.md](./photo-frame.md) | 撮影ボタンの写真に、飾り枠を付ける（360 度） | 確定 |
| [photo-timer.md](./photo-timer.md) | 撮影ボタンで、セルフタイマー（3 秒・10 秒）を使えるようにする（360 度） | 確定 |
| [chat-mascot.md](./chat-mascot.md) | チャット画面にマスコットを出す | 確定 |
| [chat-send-timeout-recovery.md](./chat-send-timeout-recovery.md) | 送信が時間切れになった後もサーバーが保存した返答を出す | 確定 |
| [chat-scroll-to-latest.md](./chat-scroll-to-latest.md) | チャットで最新の発言の頭を出す | 確定 |
| [choice-chip-style.md](./choice-chip-style.md) | 質問の選択肢（チップ）の間隔と hover の色 | 確定 |
| [preset-research.md](./preset-research.md) | 360 度 AR の事例を毎週調べてプリセットを足す（定期タスク） | 確定 |
| [image-tracking-research.md](./image-tracking-research.md) | 画像トラッキングの AR の事例を毎週集める（定期タスク） | 確定 |
| [project-list-status.md](./project-list-status.md) | トップのプロジェクト一覧に AR の種類・書き出しの状態・ページを開くリンクを出す | 確定 |
| [image-tracking-ar.md](./image-tracking-ar.md) | チャットで画像トラッキングの AR ページを作る（プリセット 8 つ・種類はヒアリングで判断） | 確定 |
| [restore-version.md](./restore-version.md) | 前に書き出した内容に戻す | 確定 |
| [ar-page-fast-load.md](./ar-page-fast-load.md) | AR ページの開始ボタンが早く押せるように、three.js を縮小して早く読み始める（360 度・画像トラッキング） | 確定 |
| [ar-page-file-versions.md](./ar-page-file-versions.md) | 置き直した AR ページが、前に開いた人の端末でも新しい内容で動くようにする（360 度・画像トラッキング） | 確定 |
| [ar-context-lost.md](./ar-context-lost.md) | 体験の途中で 3D の画面が止まったとき、理由と「開き直す」を出す（360 度・画像トラッキング） | 確定 |
| [ar-keyboard.md](./ar-keyboard.md) | PC のキーボードで AR ページを使ったときの、歩き続ける点と、見えないボタンが選ばれる点を直す（360 度・画像トラッキング） | 確定 |
| [ar-load-trouble.md](./ar-load-trouble.md) | AR ページを読み込めない・時間がかかるとき、理由と「開き直す」ボタンを出す（360 度・画像トラッキング） | 確定 |
| [lp-faq.md](./lp-faq.md) | LP（開始画面）に「よくある質問」を置く | 確定 |
| [lp-overview.md](./lp-overview.md) | LP（開始画面）に「開催概要」の表を置く（360 度・画像トラッキング） | 確定 |
| [lp-steps.md](./lp-steps.md) | LP（開始画面）に、番号つきの「流れ」を置く（360 度・画像トラッキング） | 確定 |
| [lp-step-icons.md](./lp-step-icons.md) | LP の「流れ」の手順に、絵を付けられるようにする（360 度・画像トラッキング） | 確定 |
| [lp-photos.md](./lp-photos.md) | LP（開始画面）に、横になぞってめくる「写真の並び」を置く（360 度・画像トラッキング） | 確定 |
| [chat-tab-title.md](./chat-tab-title.md) | 返答が届いたことを、タブの題名で知らせる | 確定 |
| [ar360-object-motion.md](./ar360-object-motion.md) | 360 度のオブジェクトの揺れ方（弾む・左右に揺れる・脈打つ・揺れない）を物ごとに選ぶ | 確定 |
| [share-card.md](./share-card.md) | LINE や SNS でリンクを送ったときに、タイトルと画像のカードを出す（置く先の URL を入れて ZIP を作る） | 確定 |
| [share-card-picture.md](./share-card-picture.md) | リンクを送ったときのカードに、背景の景色・かざす画像を入れる（360 度・画像トラッキング） | 確定 |
| [editor-lp-readable.md](./editor-lp-readable.md) | LP の編集画面で、読みにくい文字の色を知らせて、1 回で直せるようにする | 確定 |
| [editor-lp-widths.md](./editor-lp-widths.md) | LP の編集画面で、スマホと PC の画面での見え方を切り替えて確かめる | 確定 |
| [chat-lp-readable.md](./chat-lp-readable.md) | 会話で選んだ LP の色が読みにくいとき、Claude に知らせて直させる（360 度・画像トラッキング） | 確定 |
| [scene-fast-preview.md](./scene-fast-preview.md) | 景色を読み終わるまで、粗い景色をすぐに出す（360 度） | 確定 |
| [lp-start-button-in-view.md](./lp-start-button-in-view.md) | 長い LP でも、開始ボタンを画面の端に残していつでも押せるようにする（360 度・画像トラッキング） | 確定 |
| [treasure-chest-shape.md](./treasure-chest-shape.md) | オブジェクトの形に、金貨の入った宝箱を足す（360 度・画像トラッキング） | 確定 |
| [snowman-shape.md](./snowman-shape.md) | オブジェクトの形に、帽子とマフラーの付いた雪だるまを足す（360 度・画像トラッキング） | 確定 |
| [house-shape.md](./house-shape.md) | オブジェクトの形に、三角屋根の家を足す（360 度・画像トラッキング） | 確定 |
| [car-shape.md](./car-shape.md) | オブジェクトの形に、車を足す（360 度・画像トラッキング） | 確定 |
| [trophy-shape.md](./trophy-shape.md) | オブジェクトの形に、優勝カップ（トロフィー）を足す（360 度・画像トラッキング） | 確定 |
| [editor-align-objects.md](./editor-align-objects.md) | 3D の編集画面（360 度）で、選んだ物の大きさ・揺れ方などをほかの物にもそろえる | 確定 |
| [editor-align-parts.md](./editor-align-parts.md) | 画像トラッキングの 3D の編集画面で、選んだ部品の傾き・登場・動きなどをほかの部品にもそろえる | 確定 |
| [editor-look-at-selected.md](./editor-look-at-selected.md) | 3D の編集画面（360 度）の「体験の視点」で、選んだ物のほうを向く | 確定 |
| [editor-object-order.md](./editor-object-order.md) | 3D の編集画面（360 度）の一覧で、オブジェクトの順番を並べ替える | 確定 |
| [find-game-count-readable.md](./find-game-count-readable.md) | 見つけた数に地を敷き、明るい景色の上でも読めるようにする（360 度） | 確定 |
| [find-game-list.md](./find-game-list.md) | 見つけるゲームで、見つけた物・まだの物の一覧を出す（360 度） | 確定 |
| [background-front.md](./background-front.md) | 360 度の背景の、どの向きを正面にするかを選ぶ | 確定 |
| [scene-tour.md](./scene-tour.md) | 体験する人が、別の景色へ順に移れるようにする（360 度） | 確定 |
| [find-game-hidden-names.md](./find-game-hidden-names.md) | 見つけるゲームで、見つけるまで物の名前を隠す（360 度） | 確定 |
| [find-game-clear-sound.md](./find-game-clear-sound.md) | 見つけるゲームで全部見つけたとき、お祝いの音が鳴る（360 度） | 確定 |
| [find-game-clear-scene.md](./find-game-clear-scene.md) | 見つけるゲームで、全部見つけたら背景の景色が変わる（360 度） | 確定 |
| [lp-entrance.md](./lp-entrance.md) | LP の文と部品が、開いたときに上から順に現れる動きを付ける（360 度・画像トラッキング） | 確定 |
| [lp-scroll-entrance.md](./lp-scroll-entrance.md) | 長い LP で、下に隠れている部品が、スクロールして見えたときに現れる（360 度・画像トラッキング） | 確定 |
| [scene-choice-samples.md](./scene-choice-samples.md) | チャットで背景の景色を選ぶとき、見本の画像を見て選ぶ（360 度） | 確定 |
| [color-choice-samples.md](./color-choice-samples.md) | チャットで配色を選ぶとき、色の見本を見て選ぶ（360 度・画像トラッキング） | 確定 |
| [shape-choice-samples.md](./shape-choice-samples.md) | チャットで置く物の形を選ぶとき、形の見本の画像を見て選ぶ（360 度・画像トラッキング） | 確定 |
| [first-card-shape-samples.md](./first-card-shape-samples.md) | 最初の質問のカードで、浮かべる物の形を見本の絵から選ぶ（360 度・画像トラッキング） | 確定 |
| [image-tracking-start-trouble.md](./image-tracking-start-trouble.md) | 画像トラッキングを始められないとき、理由に合う案内と次に押せるボタンを出す | 確定 |
| [lp-season-themes.md](./lp-season-themes.md) | LP の見た目のセットに、お正月・夏祭り・紅葉など季節・行事のものを足す（360 度・画像トラッキング） | 確定 |
| [season-choice-samples.md](./season-choice-samples.md) | チャットで季節・行事を選ぶとき、見本を見て選び、AR の雰囲気をまとめて変える（360 度・画像トラッキング） | 確定 |
| [look-choice-samples.md](./look-choice-samples.md) | チャットで LP の雰囲気を選ぶとき、見た目のセットの見本を見て選ぶ（360 度・画像トラッキング） | 確定 |
| [duplicate-project.md](./duplicate-project.md) | 書き出した AR を元に、新しい AR を作る | 確定 |
| [ambient-choice-samples.md](./ambient-choice-samples.md) | チャットで周囲の演出を選ぶとき、演出の見本の画像を見て選ぶ（360 度・画像トラッキング） | 確定 |
| [preset-choice-samples.md](./preset-choice-samples.md) | チャットで型（プリセット）を選ぶとき、できあがりの見本の画像を見て選ぶ（360 度・画像トラッキング） | 確定 |
| [project-list-thumbnail.md](./project-list-thumbnail.md) | トップの一覧に、AR の見本の画像を出す | 確定 |
| [start-from-idea.md](./start-from-idea.md) | 作りたいものを書いて、AR を作り始める | 確定 |
| [ar360-pick-up.md](./ar360-pick-up.md) | 360 度の体験で、押した物を手に取り、なぞって回しながら見る | 確定 |
| [ar360-tap-info.md](./ar360-tap-info.md) | 360 度の体験で、置いた物を押すと説明が出るようにする | 確定 |
| [ar360-ambient-sound.md](./ar360-ambient-sound.md) | 360 度の体験で、景色に合う環境音（波・雨・風・小鳥・虫の声・水の中）を流す | 確定 |
| [lp-pattern.md](./lp-pattern.md) | LP（開始画面）の背景に、水玉・青海波などの模様を敷く（360 度・画像トラッキング） | 確定 |
| [firework-shapes.md](./firework-shapes.md) | 花火を、空へ昇ってから、輪・しだれ・ハート・星も混ぜて開かせる（360 度・画像トラッキング） | 確定 |
| [firework-colors.md](./firework-colors.md) | 花火の色を 1〜3 色選ぶ（360 度・画像トラッキング） | 確定 |
| [firework-on-bright.md](./firework-on-bright.md) | 花火を、明るい背景の上でも色のまま見せる（360 度・画像トラッキング） | 確定 |
| [part-orbit-heading.md](./part-orbit-heading.md) | 画像の周りを回る車・魚・鳥が、進む向きを向く（画像トラッキング） | 確定 |
| [part-pick-up.md](./part-pick-up.md) | 画像トラッキングで、押した 3D の形・画像を手に取り、なぞって回しながら大きく見る | 確定 |
| [part-pick-up-zoom.md](./part-pick-up-zoom.md) | 画像トラッキングで手に取った物・写真を、2 本の指で大きくして細部まで見る | 確定 |
| [part-motion.md](./part-motion.md) | 画像トラッキングの部品を、出た後も浮く・弾む・揺れる・脈打つように動かす | 確定 |
| [upload-auto-fit.md](./upload-auto-fit.md) | 大きすぎる画像を断らず、使える大きさに自動で縮めて送る | 確定 |
| [image-cutout.md](./image-cutout.md) | 編集画面で、ロゴ・画像・キャラクターの 1 色の背景をボタン 1 回で透明にする | 確定 |
| [image-tracking-aim-fit.md](./image-tracking-aim-fit.md) | かざす案内を、縦長の画像・横向きのスマホでも画面に収める（画像トラッキング） | 確定 |
| [image-tracking-aim-tips.md](./image-tracking-aim-tips.md) | 画像トラッキングで、画像がなかなか見つからないとき、映し方のコツを出す | 確定 |
| [icon-buttons.md](./icon-buttons.md) | アイコンで伝わるボタンを、アイコンにする（画面・編集画面） | 確定 |
| [top-page-look.md](./top-page-look.md) | トップページを、作り始めやすい見た目にする（ロゴ・つづきから・例） | 確定 |
| [chat-drop-paste-image.md](./chat-drop-paste-image.md) | チャットに、画像を落とす・貼り付けるだけで送れるようにする | 確定 |
| [create-screen-look.md](./create-screen-look.md) | 作成画面を、チャットとプレビューに集中できる見た目にする（たまに使うものは横の欄にしまう） | 確定 |
| [editor-look.md](./editor-look.md) | 編集画面を、直す物とその設定に集中できる見た目にする（選んだ行の中のボタン・開閉する欄） | 確定 |
| [chat-question-after-failure.md](./chat-question-after-failure.md) | 質問が届いた後に時間切れになっても、そのまま答えられるようにする（Claude Code の経路） | 確定 |
| [chat-leave-rest.md](./chat-leave-rest.md) | 質問カードの「残りはお任せで仕上げる」で、残りの質問を飛ばして仕上げる（360 度・画像トラッキング） | 確定 |
| [lp-countdown.md](./lp-countdown.md) | LP（開始画面）に、開催・終了までの残りを見せる「カウントダウン」を置く（360 度・画像トラッキング） | 確定 |
| [part-place-picker.md](./part-place-picker.md) | 画像トラッキングの部品を、かざす画像の 9 か所（左上・中央・右下など）から選んで置く | 確定 |
| [pattern-choice-samples.md](./pattern-choice-samples.md) | チャットで LP の背景の模様を選ぶとき、見本の画像を見て選ぶ（360 度・画像トラッキング） | 確定 |
| [photo-frame-season.md](./photo-frame-season.md) | 撮影ボタンの写真の枠に、桜・雪の結晶・ハート・星空の絵柄を足す（360 度） | 確定 |
| [ar360-look-drag.md](./ar360-look-drag.md) | 360 度の画面を上下になぞったとき、景色が指のとおりに動く | 確定 |
| [ar360-drag-at-start.md](./ar360-drag-at-start.md) | 360 度の体験を始めた直後から、なぞって見回せるようにする | 確定 |
| [editor-shape-picker.md](./editor-shape-picker.md) | 3D の編集画面で、形を見本の絵から選ぶ（360 度・画像トラッキング） | 確定 |
| [editor-photo-sample.md](./editor-photo-sample.md) | 3D の編集画面で、撮った写真のできあがりを見本で見る（360 度） | 確定 |
| [photo-date.md](./photo-date.md) | 撮影ボタンの写真に、撮った日付を入れる（360 度） | 確定 |
| [photo-qr.md](./photo-qr.md) | 撮影ボタンの写真に、その AR を開く QR コードを入れる（360 度） | 確定 |
| [photo-frame-choice-samples.md](./photo-frame-choice-samples.md) | チャットで写真の枠を選ぶとき、見本の画像を見て選ぶ（360 度） | 確定 |
| [lp-button-motion.md](./lp-button-motion.md) | LP（開始画面）の開始ボタンに、目を引く動きを付ける（360 度・画像トラッキング） | 確定 |
| [lp-heading-mark.md](./lp-heading-mark.md) | LP（開始画面）の見出しに、飾りを付ける（360 度・画像トラッキング） | 確定 |
| [ar360-look-hint.md](./ar360-look-hint.md) | 360 度の体験を始めた直後に、スマホを動かして見回せることを案内する | 確定 |
| [ar-page-look.md](./ar-page-look.md) | AR ページの見た目を、AR ページ用のデザインルール（`design-ar.md`）にそろえる（360 度・画像トラッキング） | 実装済み |
| [ambient-music.md](./ambient-music.md) | 環境音に、オルゴール・お祭りの太鼓・冬の鈴の曲を足す（360 度・画像トラッキング） | 確定 |
| [ambient-sound-kinds.md](./ambient-sound-kinds.md) | 環境音に、川のせせらぎ・たき火・セミの声・風鈴を足す（360 度） | 確定 |
| [lp-callout.md](./lp-callout.md) | LP（開始画面）に、特典やお知らせを目立たせる「お知らせの枠」を置く（360 度・画像トラッキング） | 確定 |
| [sound-choice-samples.md](./sound-choice-samples.md) | チャットで環境音を選ぶとき、その場で聞いて選ぶ（360 度） | 確定 |
| [tap-sound-choice-samples.md](./tap-sound-choice-samples.md) | チャットで押したときの音を選ぶとき、その場で聞いて選べるようにする（360 度） | 確定 |
| [tap-choice-samples.md](./tap-choice-samples.md) | チャットで物を押したときの演出を、動く見本を見て選べるようにする（360 度・画像トラッキング） | 確定 |
| [lp-part-choice-samples.md](./lp-part-choice-samples.md) | チャットで開始画面（LP）に足す部品を、見本の絵を見て選べるようにする（360 度・画像トラッキング） | 確定 |
| [lp-accent-choice-samples.md](./lp-accent-choice-samples.md) | チャットで開始画面（LP）の見出しの飾りと開始ボタンの動きを、見本を見て選べるようにする（360 度・画像トラッキング） | 確定 |
| [editor-sound-samples.md](./editor-sound-samples.md) | 3D の編集画面で、環境音をその場で聞いて選ぶ（360 度） | 確定 |
| [ar-come-back.md](./ar-come-back.md) | 別のアプリ・電話から戻ったとき、動画・声・音・カメラが続きから動く（360 度・画像トラッキング） | 確定 |
| [layout-choice-samples.md](./layout-choice-samples.md) | チャットで物の並べ方を選ぶとき、見本の画像を見て選ぶ（360 度） | 確定 |
| [image-colors.md](./image-colors.md) | チャットで送ったロゴ・画像の色を読み取り、合う配色を提案する | 確定 |
| [ambient-firefly.md](./ambient-firefly.md) | 周囲の演出に、光っては消えるホタルを足す（360 度・画像トラッキング） | 確定 |
| [ambient-shooting-star.md](./ambient-shooting-star.md) | 周囲の演出に、夜空を流れる流れ星を足す（360 度・画像トラッキング） | 確定 |
| [editor-layout-picker.md](./editor-layout-picker.md) | 3D の編集画面で、並べ方を見本の絵から選ぶ（360 度） | 確定 |
| [entrance-choice-samples.md](./entrance-choice-samples.md) | チャットで物の登場のしかたを選ぶとき、動く見本を見て選ぶ（360 度・画像トラッキング） | 確定 |
| [motion-choice-samples.md](./motion-choice-samples.md) | チャットで物の揺れ方を選ぶとき、動く見本を見て選ぶ（360 度・画像トラッキング） | 確定 |
| [editor-entrance-picker.md](./editor-entrance-picker.md) | 3D の編集画面で、物の登場のしかたを動く見本から選ぶ（360 度・画像トラッキング） | 確定 |
| [editor-tap-picker.md](./editor-tap-picker.md) | 3D の編集画面で、押したときの演出を動く見本から選ぶ（360 度・画像トラッキング） | 確定 |
| [editor-ambient-picker.md](./editor-ambient-picker.md) | 3D の編集画面で、周囲の演出を見本の絵から選ぶ（360 度・画像トラッキング） | 確定 |
| [editor-motion-picker.md](./editor-motion-picker.md) | 3D の編集画面で、揺れ方を動く見本から選ぶ（360 度・画像トラッキング） | 確定 |
| [lp-editor-style-samples.md](./lp-editor-style-samples.md) | LP の編集画面で、背景の模様・見出しの飾り・ボタンの動きを、見本を見て選ぶ（360 度・画像トラッキング） | 確定 |
| [editor-logo-colors.md](./editor-logo-colors.md) | LP の編集画面で、ロゴの色に合わせた見た目を選ぶ（360 度・画像トラッキング） | 確定 |
| [lp-lineup.md](./lp-lineup.md) | LP（開始画面）に、商品・メニュー・景品・出演者を並べる「紹介の一覧」を置く（360 度・画像トラッキング） | 確定 |
| [lp-lineup-badge.md](./lp-lineup-badge.md) | LP の「紹介の一覧」の 1 件ごとに、「数量限定」「売り切れ」などの印を付ける（360 度・画像トラッキング） | 確定 |
| [lp-stats.md](./lp-stats.md) | LP（開始画面）に、実績などの数字を大きく見せる「数字」を置く（360 度・画像トラッキング） | 確定 |
| [lp-compare.md](./lp-compare.md) | LP（開始画面）に、境目を動かして 2 枚の写真を見比べる「見比べる写真」を置く（360 度・画像トラッキング） | 確定 |
| [lp-logos.md](./lp-logos.md) | LP（開始画面）に、協賛・協力などのロゴを並べる「ロゴの並び」を置く（360 度・画像トラッキング） | 確定 |
| [lp-voices.md](./lp-voices.md) | LP（開始画面）に、体験した人・使った人の感想を並べる「お客様の声」を置く（360 度・画像トラッキング） | 確定 |
| [ar360-tap-sound.md](./ar360-tap-sound.md) | 360 度の体験で、物を押すと音が鳴るようにする | 確定 |
| [image-formats.md](./image-formats.md) | WebP・AVIF・HEIC の画像も、選ぶ・落とすだけで使えるようにする（360 度・画像トラッキング） | 確定 |
| [light-photos.md](./light-photos.md) | LP・部品に使う写真を送るとき、自動で軽くする（360 度・画像トラッキング） | 確定 |
| [chat-wait-note.md](./chat-wait-note.md) | チャットで返答を待つ間に、かかる時間の目安と、離れていてよいことを伝える | 確定 |
| [ar360-auto-look.md](./ar360-auto-look.md) | 360 度の体験で、しばらく触らないと、景色がゆっくり回って周りを見せる | 確定 |
| [lp-turning-scenery.md](./lp-turning-scenery.md) | LP（開始画面）の後ろで、体験の景色をゆっくり回して見せる（360 度） | 確定 |
| [editor-part-picker.md](./editor-part-picker.md) | LP の編集画面で、足す部品を見本の絵から選ぶ（360 度・画像トラッキング） | 確定 |
| [image-tracking-tap-sound.md](./image-tracking-tap-sound.md) | 画像トラッキングの体験で、画面を押すと音が鳴るようにする | 確定 |
| [editor-steady-view.md](./editor-steady-view.md) | 3D の編集画面で、直すたびに中央のビューが黒くなるのをなくす（360 度・画像トラッキング） | 確定 |
| [chat-point-object.md](./chat-point-object.md) | チャットの画面で、プレビューの物を押して頼む（360 度） | 確定 |
| [chat-point-part.md](./chat-point-part.md) | チャットの画面で、プレビューの部品を押して頼む（画像トラッキング） | 確定 |
| [image-tracking-start-wait.md](./image-tracking-start-wait.md) | 画像トラッキングを始めてからカメラが映るまで、準備中とカメラの許可の案内を出す | 確定 |
| [chat-undo-change.md](./chat-undo-change.md) | チャットの返答の下から、その変更を元に戻す（360 度・画像トラッキング） | 確定 |
| [image-tracking-ambient-sound.md](./image-tracking-ambient-sound.md) | 画像トラッキングで、画像が見えている間、絵に合う環境音を流せるようにする | 確定 |
| [ambient-rose-feather.md](./ambient-rose-feather.md) | 周囲の演出に、舞い落ちるバラの花びらと羽を足す（360 度・画像トラッキング） | 確定 |
| [image-tracking-found-light.md](./image-tracking-found-light.md) | 画像トラッキングで、画像を見つけた瞬間に光が走ってから、中身が出るようにする | 確定 |
| [part-shadow.md](./part-shadow.md) | 画像トラッキングで、立てた・浮かせた部品の影を、かざす画像の面に落とす | 確定 |
| [editor-season-sets.md](./editor-season-sets.md) | 3D の編集画面で、季節・行事を選んで 360 度 AR の景色・演出・音・色をまとめて変える | 確定 |
| [editor-part-season-sets.md](./editor-part-season-sets.md) | 画像トラッキングの 3D の編集画面で、季節・行事を選んで演出・音・色をまとめて変える | 確定 |
| [ar360-link-line.md](./ar360-link-line.md) | 360 度の体験で、置いた物どうしを順に線でつなぐ | 確定 |
| [info-photo.md](./info-photo.md) | 「押すと出る説明」に、写真を 1 枚付けられるようにする（360 度・画像トラッキング） | 確定 |
| [scene-tour-auto.md](./scene-tour-auto.md) | 触らないでいる間、景色めぐりを自動で次の景色へ進める（360 度） | 確定 |
| [editor-narrow-width.md](./editor-narrow-width.md) | 編集画面を幅 768px などの狭い画面で開いたとき、右の設定の値やボタンが切れないようにする（360 度・画像トラッキング） | 確定 |
| [publish-date-check.md](./publish-date-check.md) | 公開の前に、過ぎた日時と、日付に合わない曜日を自動で見つけて知らせる（360 度・画像トラッキング） | 確定 |
| [ambient-balloon.md](./ambient-balloon.md) | 周囲の演出に、空へ昇る風船を足す（360 度・画像トラッキング） | 確定 |
| [find-game-scratch-code.md](./find-game-scratch-code.md) | 見つけるゲームのクリアのカードのコードを、指でこすって出せるようにする（スクラッチ。360 度） | 確定 |
| [wizard-mascot.md](./wizard-mascot.md) | カメレオンを魔法使いの姿にする（トップのロゴ・チャットのマスコット・タブのアイコン） | 確定 |
| [lp-schedule.md](./lp-schedule.md) | LP（開始画面）に、時刻・日付と予定を順に並べる「予定表」を置く（360 度・画像トラッキング） | 確定 |
| [editor-feature-off.md](./editor-feature-off.md) | 3D の編集画面で機能を OFF にしたとき、使えなくなる体験中の UI も片付けて、そのまま確定できるようにする（360 度） | 確定 |
| [found-light-choice-samples.md](./found-light-choice-samples.md) | チャットで、画像を見つけたときの光を、動く見本を見て選べるようにする（画像トラッキング） | 確定 |
| [part-scratch.md](./part-scratch.md) | 画像トラッキングの画像・文字を銀色の面で隠し、指でこすると出てくるようにする（スクラッチ） | 確定 |
| [editor-found-light-picker.md](./editor-found-light-picker.md) | 3D の編集画面で、画像を見つけたときの光を動く見本から選ぶ（画像トラッキング） | 確定 |
