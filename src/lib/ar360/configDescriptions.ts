/**
 * set_ar_config の引数の項目ごとの説明。API の経路のツールの定義（TOOLS）と、Claude Code の経路の
 * 引数の定義（Ar360ConfigSchema の .describe()）の両方がここを使う（文がずれないように 1 か所に置く）
 */
export const CONFIG_DESCRIPTIONS = {
  /** 色の項目のうち、ほかに説明の無いもの */
  hex: '#RRGGBB',
  title: 'ページのタイトル（1〜40 文字。ブラウザのタブと一覧に出る）',
  description: 'ページの説明文（0〜200 文字。ページの情報として埋め込み、LP には出さない）',
  background: {
    self: '背景。自動生成なら type "procedural"、ユーザーがアップロードした 360 度画像なら type "image" と file（アップロード時に伝えられた名前。例 "image-1.jpg"）だけ',
    sky: '空のグラデーション（上・中・地平線）',
    stars: '星の数（0〜800）',
    celestialAzimuth: '太陽や月の方角（度、0 以上 360 未満。0 が正面、90 が右）',
    mountains: '山並みの色（奥・手前）',
    ground: '地面の色 #RRGGBB',
    gridLine: '地面の線の色 #RRGGBB',
  },
  objects: {
    self: 'オブジェクト（1〜12 個）。並べ方は layout で決める',
    label: 'オブジェクトの上に出す名前（0〜12 文字）',
    scale: '大きさの倍率（0.2〜3、既定 1）',
    height: '目の高さからの高さ m（-2〜5）。省略すると配置の型の既定',
    azimuth:
      '方角（度、0 以上 360 未満。0 が正面、90 が右）。layout が manual のときだけ必須、それ以外では書かない',
    distance: '距離 m（1〜20）。layout が manual のときだけ必須、それ以外では書かない',
    rotation: '向き（度、x・y・z それぞれ -180〜180、既定 0）。自転するときはこの向きから回る',
    spin: '自転するか（既定 true）。false ならその向きで止まる',
  },
  layout:
    '配置の型。ring（周りに等間隔）/ arc（正面を中心に width 度の弧。30〜330）/ front（正面の 60 度の弧）/ scatter（seed の乱数でばらばら。0〜999999 の整数）/ manual（オブジェクトごとに azimuth と distance）。distance は manual 以外で共通の距離 m（1〜20）',
  lp: {
    self: 'LP（開始画面）。部品（blocks）を上から順に並べて組む。体験の雰囲気に合わせて提案し、ユーザーの確認を取ってから決める',
    align: '文字の揃え（左 / 中央）',
    verticalPosition: '部品のまとまりを置く縦の位置（上 / 中央 / 下）',
    background: {
      self: '背景。solid（color 1 色）/ gradient（from から to への 2 色）/ blurredPanorama（360 度背景をぼかして敷く）/ image（アップロードした画像 file を敷き、dim で暗くする。file と dim は必須）',
      file: 'アップロードした画像の名前（例 "image-2.jpg"）',
      dim: '画像を暗くする度合い（0〜0.8。文字を読みやすくする）',
    },
    textColor: '文字の色 #RRGGBB',
    buttonColor: 'ボタンの色 #RRGGBB',
    buttonTextColor: 'ボタンの文字の色 #RRGGBB',
    font: '書体（ゴシック / 明朝 / 丸ゴシック。端末に入っているものを使う）',
    buttonRadius: 'ボタンの角（四角 / 角丸 / 丸）',
    blocks:
      '部品（1〜12 個、上から順）。開始ボタン（button）はちょうど 1 つ置く。開始ボタンを押すとセンサーとカメラの許可を求める',
    block:
      '種類ごとに括弧内の項目はすべて必須。image（file・width small / medium / full・rounded・alt 0〜60 文字）/ logo（file・alt）/ heading（text 1〜40 文字・size small / medium / large）/ text（text 1〜300 文字）/ list（items 1〜6 行、各 1〜60 文字）/ button（text 1〜20 文字）/ howTo（許可とドラッグ操作の説明）/ spacer（size small / medium / large）。file はアップロードした画像の名前で、LP の画像は 5 MB 以下・4096×4096 画素以下',
    rounded: '角を丸くするか',
    alt: '画像の代わりの文（読み上げ用）',
  },
  ui: {
    self: '体験中の画面の部品。none（出さない）/ top（上）/ bottom（下）。体験に要るものだけ出す。センサー・カメラが使えないときの案内は常に下に出る',
    compass: '方角の目盛り',
    viewToggle: 'カメラと 360 度背景の切り替え',
    sound: '音のオン・オフ。立体音響か花火が ON のときだけ出せる',
    recenter: '中央に戻って正面をそろえるボタン',
    counter: '見つけた数。見つけるゲームが ON のときだけ出せる',
    reticle: '画面中央の照準。見つけるゲームが ON のときだけ出せる',
  },
  features: {
    findGame: '見つけるゲーム（見つめる・タップ・近づく）',
    spatialAudio: '見つけていないものが鳴る立体音響',
    fireworks: '空をタップすると花火、全部見つけると連発',
    walking: '歩数（PC は W・S キー）で前後に移動',
  },
} as const;
