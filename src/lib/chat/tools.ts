import type { BetaTool } from '@anthropic-ai/sdk/resources/beta';
import { z } from 'zod';
import { sampleAmbient } from '../ar/ambientSamples';
import { ENTRANCE_PREFIXES, sampleEntrance } from '../ar/entranceSamples';
import { sampleLayout } from '../ar/layoutSamples';
import { LP_ACCENT_PREFIXES, sampleLpAccent } from '../ar/lpAccentSamples';
import { sampleLpPart } from '../ar/lpPartSamples';
import { sampleMotion } from '../ar/motionSamples';
import { samplePattern } from '../ar/patternSamples';
import { samplePhotoFrame } from '../ar/photoFrameSamples';
import { samplePreset } from '../ar/presetSamples';
import { sampleSeason } from '../ar/seasonSamples';
import { sampleSound, sampleTapSound } from '../ar/soundSamples';
import { sampleTap, TAP_PREFIXES } from '../ar/tapSamples';
import {
  AMBIENT_AMOUNTS,
  AMBIENT_SOUNDS,
  AMBIENT_TYPES,
  BADGE_LOOKS,
  CLEAR_SOUNDS,
  COMPARE_SHAPES,
  Color,
  ENTRANCES,
  FIREWORK_COLORS_DESCRIPTION,
  LAYOUT_TYPES,
  LP_BUTTON_MOTIONS,
  LP_ENTRANCES,
  LP_HEADING_MARKS,
  LP_PATTERNS,
  MAX_FIREWORK_COLORS,
  MAX_TOUR_SCENES,
  OBJECT_INFO_DESCRIPTION,
  OBJECT_MOTIONS,
  OBJECT_ORBITS,
  OBJECT_SHAPES,
  PHOTO_FRAMES,
  PRESET_IDS,
  STEP_ICONS,
  TAP_BURSTS,
  TAP_SOUNDS,
  TURNING_PANORAMA_DESCRIPTION,
} from '../ar360/config';
import { sampleTheme } from '../ar360/lpThemes';
import { SCENE_IDS } from '../ar360/scenes';
import {
  APPEAR_DESCRIPTION,
  APPEARS,
  FOUND_LIGHT_DESCRIPTION,
  FOUND_LIGHTS,
  IMAGE_TRACKING_PRESET_IDS,
  ImageTrackingConfigSchema,
  INFO_DESCRIPTION,
  ORBITS,
  PART_AMBIENT_SOUND_DESCRIPTION,
  PART_MOTION_DESCRIPTION,
  PART_MOTIONS,
  PART_PICK_UP_DESCRIPTION,
  PART_TAP_SOUND_DESCRIPTION,
  PART_TYPES,
  SCRATCH_DESCRIPTION,
  SHOW_ON_PC_DESCRIPTION,
  TAP_TYPES,
} from '../imageTracking/config';
import { FOUND_LIGHT_PREFIX, sampleFoundLight } from '../imageTracking/foundLightSamples';
import { validLabels } from '../projects/questionLabels';
import type { Question, QuestionOption, QuestionPart } from '../projects/types';
import { offersShapes, skipOption } from './a2ui';

const color = { type: 'string', description: '#RRGGBB' };

// 画像のカードの用途と、まとめた質問の説明。API の経路（JSON Schema）と Claude Code の経路（zod の describe）で同じ文を使う
const PURPOSE_DESCRIPTION =
  'アップロードのカードの用途（image が true のときは必須）。画像は JPEG・PNG・WebP・AVIF を選べる。lp = LP の画像・ロゴ・LP の背景・押すと出る説明の写真と、画像トラッキングの部品の画像・透過 PNG のキャラクター（5 MB・4096×4096 画素まで）、background = 360 度背景（10 MB・8192×4096 画素まで。回答で横:縦が 2:1 かどうかが返る）、target = 画像トラッキングのかざす画像（10 MB まで、短辺 480 画素以上・長辺 640〜4096 画素。回答で模様の少なさの注意が返ることがある）、video = 動画（映像が H.264 の MP4、50 MB・60 秒まで。グリーンバックのキャラクターの動画も）、audio = 声（MP3、5 MB・60 秒まで）';

const PART_DESCRIPTIONS = {
  questions:
    'まとめた質問（2〜4 個、見出しは重ねない）。使うときは text を前置きの文にし、options を空、multiple と allowText を false にする。各質問は選択肢か自由記述のどちらかが要る',
  label: '見出し（20 文字以内。改行とコロンは使わない。回答の行の頭に付く）',
  text: '質問文（200 文字以内）',
  options: '選択肢（0〜8 個）。label は 1〜40 文字、value は英数字の短い識別子',
  multiple: '複数選択できるか',
  allowText: '自由記述欄を出すか',
};

const OPTIONS_SCHEMA = {
  type: 'array',
  description: PART_DESCRIPTIONS.options,
  items: {
    type: 'object',
    properties: { label: { type: 'string' }, value: { type: 'string' } },
    required: ['label', 'value'],
    additionalProperties: false,
  },
};

const MAX_SAMPLE_COLORS = 5;
const COLORS_DESCRIPTION = `配色を選ぶ質問だけに付ける、見本の色（#RRGGBB を 1〜${MAX_SAMPLE_COLORS} 色）。画面では選択肢の上に、書いた順に左から並ぶ。LP なら背景・文字・ボタンの順、置く物なら物の色を書く。まとめた質問では使えない`;

/** 1 問の質問の選択肢。見本の色を付けられる（docs/specs/color-choice-samples.md） */
const SAMPLED_OPTIONS_SCHEMA = {
  ...OPTIONS_SCHEMA,
  items: {
    ...OPTIONS_SCHEMA.items,
    properties: {
      ...OPTIONS_SCHEMA.items.properties,
      colors: {
        type: 'array',
        description: COLORS_DESCRIPTION,
        items: color,
        minItems: 1,
        maxItems: MAX_SAMPLE_COLORS,
      },
    },
  },
};

const LP_SCHEMA = {
  type: 'object',
  description:
    'LP（開始画面）。部品（blocks）を上から順に並べて組む。体験の雰囲気に合わせて提案し、ユーザーの確認を取ってから決める',
  properties: {
    align: {
      type: 'string',
      enum: ['left', 'center'],
      description: '文字の揃え（左 / 中央）',
    },
    verticalPosition: {
      type: 'string',
      enum: ['top', 'center', 'bottom'],
      description: '部品のまとまりを置く縦の位置（上 / 中央 / 下）',
    },
    background: {
      type: 'object',
      description: `背景。solid（color 1 色）/ gradient（from から to への 2 色）/ blurredPanorama（360 度背景、画像トラッキングではかざす画像をぼかして敷く）/ turningPanorama（${TURNING_PANORAMA_DESCRIPTION}）/ image（アップロードした画像 file を敷き、dim で暗くする。file と dim は必須）`,
      properties: {
        type: {
          type: 'string',
          enum: ['solid', 'gradient', 'blurredPanorama', 'turningPanorama', 'image'],
        },
        color: { type: 'string', description: '#RRGGBB' },
        from: { type: 'string', description: '#RRGGBB' },
        to: { type: 'string', description: '#RRGGBB' },
        file: {
          type: 'string',
          description: 'アップロードした画像の名前（例 "image-2.jpg"）',
        },
        dim: {
          type: 'number',
          description: '画像を暗くする度合い（0〜0.8。文字を読みやすくする）',
        },
      },
      required: ['type'],
    },
    textColor: { type: 'string', description: '文字の色 #RRGGBB' },
    buttonColor: { type: 'string', description: 'ボタンの色 #RRGGBB' },
    buttonTextColor: { type: 'string', description: 'ボタンの文字の色 #RRGGBB' },
    font: {
      type: 'string',
      enum: ['gothic', 'mincho', 'rounded'],
      description: '書体（ゴシック / 明朝 / 丸ゴシック。端末に入っているものを使う）',
    },
    buttonRadius: {
      type: 'string',
      enum: ['square', 'rounded', 'pill'],
      description: 'ボタンの角（四角 / 角丸 / 丸）',
    },
    entrance: {
      type: 'string',
      enum: [...LP_ENTRANCES],
      description:
        '部品の現れ方。ページを開いたとき、文と部品が上から順に 0.6 秒ずつかけて現れる。画面の下に隠れている部品は、スクロールして見えたときに現れる。none（動かさない）/ fade（ふわっと）/ rise（下から浮かび上がる）。開始ボタンと背景は動かない。省くと前の値が残る（やめるときは none を書く）。一度も書いていなければ none',
    },
    pattern: {
      type: 'string',
      enum: [...LP_PATTERNS],
      description:
        '背景に敷く模様。none（なし）/ dots（水玉）/ stripes（しま）/ check（市松）/ waves（青海波）/ asanoha（麻の葉）/ stars（星）/ hearts（ハート）/ confetti（紙吹雪）。色はボタンの色をうすく重ねる。background が solid・gradient のときだけ出る。省くと前の値が残る（やめるときは none を書く）。一度も書いていなければ none',
    },
    buttonMotion: {
      type: 'string',
      enum: [...LP_BUTTON_MOTIONS],
      description:
        '開始ボタンの動き。どこを押せば始まるかに目を向ける。none（動かさない）/ ripple（ボタンの周りに輪が広がる）/ shine（ボタンの上を光が横切る）。ボタンの場所と大きさは動かない。省くと前の値が残る（やめるときは none を書く）。一度も書いていなければ none',
    },
    headingMark: {
      type: 'string',
      enum: [...LP_HEADING_MARKS],
      description:
        '見出しの飾り。LP の見出しすべてに付く。none（なし）/ marker（文字の下半分に蛍光ペン）/ underline（見出しの下に短い線）/ rays（見出しの両わきに斜めの線。＼ 見出し ／）。色はボタンの色から決まる。省くと前の値が残る（やめるときは none を書く）。一度も書いていなければ none',
    },
    blocks: {
      type: 'array',
      description:
        '部品（1〜12 個、上から順）。開始ボタン（button）はちょうど 1 つ置く。開始ボタンを押すと、360 度では傾きセンサー、画像トラッキングではカメラの許可を求める',
      items: {
        type: 'object',
        description:
          '種類ごとに括弧内の項目はすべて必須。image（file・width small / medium / full・rounded・alt 0〜60 文字）/ logo（file・alt）/ heading（text 1〜40 文字・size small / medium / large）/ text（text 1〜300 文字）/ list（items 1〜6 行、各 1〜60 文字）/ button（text 1〜20 文字）/ howTo（許可と操作の説明。AR の種類に合う文をサーバーが入れる）/ spacer（size small / medium / large）/ note（text 1〜200 文字。小さな文字の注意書き。改行できる。注意事項・権利の表記・問い合わせ先・期間など、ユーザーが話したことだけを書き、会社名・連絡先・URL・日付を作らない。「周りに気をつけて体験してください」のような安全の注意は提案してよい）/ divider（項目なし。部品の間を分ける細い横線。体験の説明と応募の条件・注意書きなど、内容のまとまりを分けたいときに使う） / share（text 1〜20 文字。ページの URL を友だちに送るボタン。押すとスマホの共有シートが開く。開始ボタンより控えめな枠だけのボタンになる。送り先のサービスと送る文は選べない）/ faq（questions 1〜6 組、各 { question 1〜60 文字・answer 1〜200 文字 }。よくある質問。質問だけが並び、押すと答えが開く。答えは改行できる）/ overview（rows 1〜8 行、各 { label 1〜12 文字・value 1〜100 文字 }。開催概要。左に項目（期間・場所・参加費など）、右に内容を並べた表。内容は改行できる。リンクにはならない）/ steps（steps 2〜6 個、各 { title 1〜20 文字・detail 0〜100 文字・icon（省略できる） }。流れ。応募・参加・来店などの手順を、1 から始まる番号つきで上から順に見せる。番号は自動で付くので title に書かない。detail は補足で、改行でき、要らなければ空の文字にする。リンクにはならない。icon は丸の中に出す絵で、phone スマホ / scan 読み取る / camera 撮る / search 探す / store お店 / pin 場所 / ticket チケット・クーポン / gift プレゼント / stamp スタンプ / pencil 書く・申し込む / mail メール / calendar 日にち / bag 買い物 / share 広める / check 完了。none は絵なし。絵が無ければ丸の中は番号になり、絵を付けると番号は見出しの前に出る。一度でも絵を付けたら、書き出し直すときはすべての手順に書く）/ photos（photos 2〜8 枚、各 { file・caption 0〜40 文字 }。写真の並び。写真を正方形に切って横 1 列に並べ、横になぞってめくって見せる。caption は写真の下の短い説明で、要らなければ空の文字にする）/ countdown（label 1〜20 文字・at・done 1〜40 文字。カウントダウン。label（「開催まで」など）の下に、at までの残りを日・時間・分・秒で出す。at は日本時間の 2026-12-31T18:00 の形。過ぎると残りの代わりに done の文（「開催中です」など）だけが出る）/ callout（title 1〜20 文字・text 0〜100 文字・look line / coupon / filled。お知らせの枠。特典・割引・お知らせなど、いちばん見てほしい一言を枠で囲んで目立たせる。line は枠線、coupon はクーポン券のような破線、filled はボタンの色で塗りつぶす。text は改行でき、要らなければ空の文字にする。押せず、リンクにもならない） / lineup（entries 1〜6 個、各 { file・name 1〜30 文字・sub 0〜30 文字・detail 0〜100 文字・badge（省略できる） }。紹介の一覧。商品・メニュー・景品・出演者などを、左に正方形の写真、右に名前・値段や肩書き（sub）・説明（detail）の組で、上から並べて見せる。detail は改行できる。file・sub・detail は、写真が無い・要らないなら空の文字にする。書き出し直すときは、変える依頼が無ければ前の file をそのまま書く。badge は名前の上に出す「数量限定」などの印で、{ text 1〜10 文字・look filled / line }。filled はボタンの色で塗りつぶし、line は枠線だけ。要らなければ省く。一度でも印を付けたら、書き出し直すときはすべての組に書く（印の無い組は null）。押せず、リンクにもならない）/ stats（figures 1〜4 個、各 { value 1〜10 文字・label 1〜16 文字 }。数字。来場者数・創業からの年数・店舗の数などの実績を、大きな数字（value。単位も含めて「120 万人」のように書く）と、その下の小さな文（label。何の数字か）で、2 列に並べて見せる）/ compare（before・beforeLabel 0〜10 文字・after・afterLabel 0〜10 文字・shape wide / square / tall・caption 0〜40 文字。見比べる写真。before を左、after を右にして 2 枚を同じ枠に重ね、見る人が境目を左右になぞって見比べる。beforeLabel・afterLabel は写真の上に出す短い名前（「昔」「今」など）、caption は写真の下の説明で、要らなければ空の文字にする。shape は枠の形で、横長の写真なら wide（4:3）、正方形なら square、縦長なら tall（3:4）。はみ出す端は切れる）/ voices（voices 1〜4 個、各 { text 1〜120 文字・by 0〜20 文字 }。お客様の声。実際に使った人・来た人の感想（text。改行できる）と話した人（by。「30 代・来場者」など。分からなければ空の文字にする）を、引用の形で 1 つずつ枠に囲んで上から並べる。押せず、リンクにもならない）/ logos（title 0〜20 文字・logos 2〜8 個、各 { file・name 0〜30 文字 }・plate。ロゴの並び。協賛・協力・取扱ブランドなどのロゴを、切らずに同じ大きさの枠で格子に並べる。title は上に出す小さな見出し（「協賛」など）で、要らなければ空の文字にする。name は読み上げ用の会社名で、画面には出ない。分からなければ空の文字にする。plate が true なら後ろに白い地を敷き、false なら敷かない（白抜きのロゴ用）。押せず、リンクにもならない）/ schedule（plans 2〜10 個、各 { time 1〜20 文字・title 1〜30 文字・detail 0〜100 文字 }。予定表。時刻や日付（time。「10:00」「12月20日（日）」「1975 年」など、書いたとおりに出る）・予定や出来事の名前（title）・説明（detail。改行できる。無ければ空の文字にする）を、縦の線でつないで上から順に見せる。書いた順に並ぶので、早い順に書く。押せず、リンクにもならない）。file・before・after はアップロードした画像の名前で、LP の画像は 5 MB 以下・4096×4096 画素以下',
        properties: {
          type: {
            type: 'string',
            enum: [
              'image',
              'logo',
              'heading',
              'text',
              'list',
              'button',
              'howTo',
              'spacer',
              'note',
              'divider',
              'share',
              'faq',
              'overview',
              'steps',
              'photos',
              'countdown',
              'callout',
              'lineup',
              'stats',
              'compare',
              'voices',
              'logos',
              'schedule',
            ],
          },
          text: { type: 'string' },
          size: { type: 'string', enum: ['small', 'medium', 'large'] },
          items: { type: 'array', items: { type: 'string' } },
          questions: {
            type: 'array',
            items: {
              type: 'object',
              properties: { question: { type: 'string' }, answer: { type: 'string' } },
              required: ['question', 'answer'],
            },
          },
          rows: {
            type: 'array',
            items: {
              type: 'object',
              properties: { label: { type: 'string' }, value: { type: 'string' } },
              required: ['label', 'value'],
            },
          },
          steps: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                detail: { type: 'string' },
                icon: { type: 'string', enum: [...STEP_ICONS, 'none'] },
              },
              required: ['title', 'detail'],
            },
          },
          photos: {
            type: 'array',
            items: {
              type: 'object',
              properties: { file: { type: 'string' }, caption: { type: 'string' } },
              required: ['file', 'caption'],
            },
          },
          entries: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                file: { type: 'string' },
                name: { type: 'string' },
                sub: { type: 'string' },
                detail: { type: 'string' },
                badge: {
                  type: ['object', 'null'],
                  properties: {
                    text: { type: 'string' },
                    look: { type: 'string', enum: [...BADGE_LOOKS] },
                  },
                  required: ['text', 'look'],
                },
              },
              required: ['file', 'name', 'sub', 'detail'],
            },
          },
          figures: {
            type: 'array',
            items: {
              type: 'object',
              properties: { value: { type: 'string' }, label: { type: 'string' } },
              required: ['value', 'label'],
            },
          },
          voices: {
            type: 'array',
            items: {
              type: 'object',
              properties: { text: { type: 'string' }, by: { type: 'string' } },
              required: ['text', 'by'],
            },
          },
          logos: {
            type: 'array',
            items: {
              type: 'object',
              properties: { file: { type: 'string' }, name: { type: 'string' } },
              required: ['file', 'name'],
            },
          },
          plans: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                time: { type: 'string' },
                title: { type: 'string' },
                detail: { type: 'string' },
              },
              required: ['time', 'title', 'detail'],
            },
          },
          plate: { type: 'boolean', description: 'ロゴの並びのロゴの後ろに白い地を敷くか' },
          before: { type: 'string' },
          beforeLabel: { type: 'string' },
          after: { type: 'string' },
          afterLabel: { type: 'string' },
          shape: { type: 'string', enum: [...COMPARE_SHAPES] },
          caption: { type: 'string' },
          label: { type: 'string' },
          at: { type: 'string' },
          done: { type: 'string' },
          title: { type: 'string' },
          look: { type: 'string', enum: ['line', 'coupon', 'filled'] },
          file: { type: 'string' },
          width: { type: 'string', enum: ['small', 'medium', 'full'] },
          rounded: { type: 'boolean', description: '角を丸くするか' },
          alt: { type: 'string', description: '画像の代わりの文（読み上げ用）' },
        },
        required: ['type'],
      },
    },
  },
  required: [
    'align',
    'verticalPosition',
    'background',
    'textColor',
    'buttonColor',
    'buttonTextColor',
    'font',
    'buttonRadius',
    'blocks',
  ],
};

const COMPLETION_SCHEMA = {
  type: 'object',
  description:
    '見つけるゲームで全部見つけたときに出すクリアのメッセージ。「閉じる」を押すまで画面の中央にカードで出し続ける（景品の受け取り方・お礼など、見せ続けたい文）。type が message のときは heading（1〜20 文字）と text（0〜120 文字。改行してよい）が必須で、code（クーポンコード・合言葉）と codeScratch（コードをこすって出す）は任意。none のときはどれも書かない。見つけるゲームが ON のときだけ message にできる。カードには「もう一度遊ぶ」のボタンがいつも付く（ページを開き直さずに最初から遊び直せる。設定では消せない。前に書き出したページには、書き出し直すまで付かない）',
  properties: {
    type: {
      type: 'string',
      enum: ['none', 'message'],
      description:
        'none 出さない（全部見つけたら「全部見つけました」を 3 秒だけ出す）/ message カードを出す',
    },
    heading: { type: 'string', description: 'カードの見出し（1〜20 文字）' },
    text: { type: 'string', description: 'カードの文（0〜120 文字）' },
    code: {
      type: 'string',
      description:
        'カードに大きく出すクーポンコード・合言葉（0〜20 文字、改行・目に見えない文字なし）。「コピー」のボタンが付く。ユーザーが話したものだけを書き、作らない。全員に同じものが出る。省くと前の値が残る（消すときは "" を書く）',
    },
    codeScratch: {
      type: 'boolean',
      description:
        'true にすると、カードが出たときコードを銀色の面で隠し、指でこすると出てくる（スクラッチ）。「こすらずに見る」のボタンも付く。code があるときだけ効く。見せ方だけで、当たり・はずれは作れない（全員に同じコードが出る）。一度も書いていなければ false。省くと前の値が残る（やめるときは false を書く）',
    },
  },
  required: ['type'],
};

const AMBIENT_SCHEMA = {
  type: 'object',
  description:
    '周囲の演出（パーティクル）。1 種類だけ。type が none 以外のときは colors（#RRGGBB を 1〜3 個。粒ごとに均等に割り当てる）と amount（few 少なめ / normal ふつう / many 多め）が必須。none のときは colors と amount を書かない。花火とは併用できる',
  properties: {
    type: {
      type: 'string',
      enum: ['none', ...AMBIENT_TYPES],
      description:
        'none なし / snow 雪 / petals 桜の花びら / confetti 紙吹雪 / sparkle きらめき / bubbles シャボン玉 / hearts ハート / leaves 落ち葉 / notes 音符 / stars 星 / rain 雨 / lanterns 空へ昇るランタン / butterflies 舞う蝶 / fireflies ゆっくり明滅して漂うホタル / shootingStars 夜空を流れる流れ星 / rosePetals 舞い落ちるバラの花びら / feathers ゆらゆら落ちる羽 / balloons 空へ昇る風船',
    },
    colors: {
      type: 'array',
      items: { type: 'string', description: '#RRGGBB' },
      minItems: 1,
      maxItems: 3,
    },
    amount: { type: 'string', enum: [...AMBIENT_AMOUNTS] },
  },
  required: ['type'],
};

const FIREWORK_COLORS_SCHEMA = {
  type: 'array',
  items: { type: 'string', description: '#RRGGBB' },
  maxItems: MAX_FIREWORK_COLORS,
  description: FIREWORK_COLORS_DESCRIPTION,
};

export const ASK_USER = 'ask_user';
/** ask_user の入力が parseQuestion を通らなかったときに Claude へ返す文（2 つの経路で同じ） */
export const BAD_QUESTION =
  '質問の形が正しくありません。text は 1〜200 文字、選択肢は 8 個まで（label と value は各 1〜40 文字。value は重ねない。colors は #RRGGBB を 1〜5 色で、付けた質問と、value が look-・season-・partseason- で始まる質問の文と label には色コードを書かない。value が shape-・particle-・pattern-・frame-・sound-・tapsound-・layout-・season-・partseason-・lpblock-・lphead-・lpgo-・tapburst-・tapfall-・foundlight-・motion-・entrance-・appear-・look-・preset- のどれかで始まる質問の文と label には、その前置きを書かない。value が look-・particle-・pattern-・frame-・sound-・tapsound-・layout-・season-・partseason-・lphead-・lpgo-・tapburst-・tapfall-・foundlight-・motion-・entrance-・appear- で始まる選択肢を出すときは multiple を false にし、look-・pattern-・frame-・sound-・tapsound-・layout-・season-・partseason-・lpblock-・lphead-・lpgo-・tapburst-・tapfall-・foundlight-・motion-・entrance-・appear- の選択肢には colors を付けず、season- と partseason-、lphead- と lpgo-、tapburst- と tapfall- は 1 つの質問に混ぜない）、選択肢か自由記述のどちらかが必要です。questions を使うときは 2〜4 個、見出しは 1〜20 文字で重ならないようにし、text の側には選択肢・複数選択・自由記述・画像を付けません。アップロードのカード（image: true）には purpose（lp・background・target・video・audio のどれか）が必要です。';
export const SET_AR_CONFIG = 'set_ar_config';
export const SET_IMAGE_TRACKING_CONFIG = 'set_image_tracking_config';

const UPLOAD_PURPOSES = ['lp', 'background', 'target', 'video', 'audio'] as const;

const POSITION = { type: 'string', enum: ['none', 'top', 'bottom'] };
const PLACEMENT_PROPERTIES = {
  x: {
    type: 'number',
    description: '横の位置（-1.5〜1.5。かざす画像の幅を 1 とし、画像の中心が 0、右が +）',
  },
  y: { type: 'number', description: '縦の位置（-1.5〜1.5。画像の幅を 1 とし、上が +）' },
  z: { type: 'number', description: '画像から手前への浮き（0〜1。画像の幅を 1 とする）' },
  size: { type: 'number', description: '大きさ（0.05〜2。部品の幅を、画像の幅を 1 として）' },
  tilt: {
    type: 'number',
    description: '起こす角度（度、0〜90。0 は画像に寝かせて貼る、90 は画像から垂直に立てる）',
  },
  appear: {
    type: 'string',
    enum: [...APPEARS],
    description: APPEAR_DESCRIPTION,
  },
  afterVideo: {
    type: 'boolean',
    description: 'くり返さない動画が終わってから出す（動画以外の部品だけ。省略は false）',
  },
  delay: {
    type: 'number',
    description:
      '出るまでの待ち時間（秒、0〜10。省略は 0）。画像を見つけてから（afterVideo の部品は動画が終わってから）数える。部品を順に出すときに使う',
  },
  orbit: {
    type: 'string',
    enum: [...ORBITS],
    description:
      'かざす画像の中心の周りを回る（shape・image・text だけ。省略は回らない）。slow は 20 秒・normal は 10 秒・fast は 5 秒で 1 周。x・y に置いた所までの距離が半径になる',
  },
  motion: { type: 'string', enum: [...PART_MOTIONS], description: PART_MOTION_DESCRIPTION },
  scratch: { type: 'boolean', description: SCRATCH_DESCRIPTION },
};
const PLACEMENT_REQUIRED = ['x', 'y', 'z', 'size', 'tilt', 'appear'];

export const TOOLS: BetaTool[] = [
  {
    name: ASK_USER,
    description:
      'ユーザーに質問カードを 1 枚出す。画面には質問文・選択肢（ボタン）・自由記述欄・送信ボタンが表示される。questions を渡すと、1 枚のカードに質問を 2〜4 個まとめて出し（まとめた質問）、text はその前置きの文になる。回答は質問ごとに「見出し: 答え」の行で返り、空欄の質問は「お任せ」になる。image を true にすると、アップロードのカード（「画像を選ぶ」と「画像を使わない」。動画・声のカードでは「動画を選ぶ」「動画を使わない」などになる。かざす画像のカードには「使わない」を出さない）になり、回答はアップロードしたファイルの名前か「〜を使わない」で返ってくる（purpose で用途を決める。かざす画像を用意できないときは、ユーザーがチャット欄で伝えてくる）。呼ぶとこの返答は終わり、ユーザーの回答がこのツールの結果として返ってくる。1 回の返答で 1 つだけ呼ぶ。',
    input_schema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '質問文（200 文字以内）' },
        options: SAMPLED_OPTIONS_SCHEMA,
        multiple: { type: 'boolean', description: '複数選択できるか' },
        allowText: { type: 'boolean', description: '自由記述欄を出すか' },
        image: {
          type: 'boolean',
          description:
            'アップロードのカードにするか（LP の画像・ロゴ・LP の背景・360 度背景・かざす画像・部品の画像・説明の写真・動画・声が要るとき）。true のときは purpose を必ず付け、options を空、multiple と allowText を false にする。questions とは一緒に使えない',
        },
        purpose: {
          type: 'string',
          enum: [...UPLOAD_PURPOSES],
          description: PURPOSE_DESCRIPTION,
        },
        questions: {
          type: 'array',
          description: PART_DESCRIPTIONS.questions,
          items: {
            type: 'object',
            properties: {
              label: { type: 'string', description: PART_DESCRIPTIONS.label },
              text: { type: 'string', description: PART_DESCRIPTIONS.text },
              options: OPTIONS_SCHEMA,
              multiple: { type: 'boolean', description: PART_DESCRIPTIONS.multiple },
              allowText: { type: 'boolean', description: PART_DESCRIPTIONS.allowText },
            },
            required: ['label', 'text', 'options', 'multiple', 'allowText'],
            additionalProperties: false,
          },
        },
      },
      required: ['text', 'options', 'multiple', 'allowText'],
      additionalProperties: false,
    },
  },
  {
    name: SET_AR_CONFIG,
    description:
      '360 度 AR ページの設定を丸ごと渡して書き出す。サーバーが検証し、問題があればエラーの内容を返すので直して呼び直す。書き出すとユーザーの画面のプレビューが更新される。方向性を確認する途中で何度呼んでもよい。preset・features.ambient・ui.photo・ui.photoCaption・ui.photoDate・ui.photoQr・ui.photoFrame・features.completion・features.tap・features.entrance・features.findOrder・features.hideNames・features.findHint・features.clearScene・features.sceneTour・features.pickUp・features.autoLook・features.linkLine・features.fireworkColors・features.ambientSound・features.tapSound・features.clearSound は省くと前の値が残る（周囲の演出を消すときは features.ambient に { "type": "none" }、撮影ボタンを消すときは ui.photo に "none"、写真の文字を消すときは ui.photoCaption に ""、写真に日付を入れるのをやめるときは ui.photoDate に false、写真に QR コードを入れるのをやめるときは ui.photoQr に false、写真の枠を消すときは ui.photoFrame に "none"、クリアのメッセージを消すときは features.completion に { "type": "none" }、クリアのカードのコードを消すときは features.completion.code に ""、押したときの演出を消すときは features.tap に "none"、登場のしかたを元のふくらむ動きに戻すときは features.entrance に "pop"、見つける順番をやめるときは features.findOrder に、名前を隠すのをやめるときは features.hideNames に、見つからないときのヒントをやめるときは features.findHint に false、全部見つけても景色を変えないときは features.clearScene に "none"、景色めぐりをやめるときは features.sceneTour に []、手に取って見るのをやめるときは features.pickUp に false、自動で見回すのをやめるときは features.autoLook に false、置いた物をつなぐ線をやめるときは features.linkLine に false、花火の色を 7 色に戻すときは features.fireworkColors に []、環境音を消すときは features.ambientSound に "none"、押したときの音を消すときは features.tapSound に "none"、クリアの音を消すときは features.clearSound に "none" を書く。preset を変えた書き出しでは、features.ambient を省くと演出なしになる。見つけるゲームを OFF にした書き出しでは features.completion を、撮影ボタンを出さない書き出しでは ui.photoCaption・ui.photoDate・ui.photoQr・ui.photoFrame を引き継がない）。',
    input_schema: {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          description: 'ページのタイトル（1〜40 文字。ブラウザのタブと一覧に出る）',
        },
        description: {
          type: 'string',
          description: 'ページの説明文（0〜200 文字。ページの情報として埋め込み、LP には出さない）',
        },
        background: {
          type: 'object',
          description:
            '360 度背景。用意した景色なら type "scene" と scene（景色の id）。ユーザーの話した用途・場所・季節・時間帯・雰囲気に合う景色を選ぶ。ユーザーがアップロードした 360 度画像なら type "image" と file（アップロード時に伝えられた名前。例 "image-1.jpg"）。どちらにも turn を付けられる。色で空や山を描く背景は作れない',
          properties: {
            type: { type: 'string', enum: ['scene', 'image'] },
            scene: { type: 'string', enum: [...SCENE_IDS], description: '景色の id' },
            file: { type: 'string', pattern: '^image-[1-9][0-9]*\\.(jpg|png)$' },
            turn: {
              type: 'integer',
              minimum: -180,
              maximum: 180,
              description:
                '画像のどこを体験の正面にするか。画像の中央から右へ何度の所か（-180〜180 の整数。左は負）。省略・0 は画像の中央。同じ背景のまま省くと前の値が残る（戻すときは 0 を書く。別の背景に替えた書き出しでは残らない）',
            },
          },
          required: ['type'],
        },
        objects: {
          type: 'array',
          description: 'オブジェクト（1〜12 個）。並べ方は layout で決める',
          items: {
            type: 'object',
            properties: {
              shape: { type: 'string', enum: [...OBJECT_SHAPES] },
              color: { type: 'string', description: '#RRGGBB' },
              label: {
                type: 'string',
                description: 'オブジェクトの上に出す名前（0〜12 文字）',
              },
              scale: { type: 'number', description: '大きさの倍率（0.2〜3、既定 1）' },
              height: {
                type: 'number',
                description: '目の高さからの高さ m（-2〜5）。省略すると配置の型の既定',
              },
              azimuth: {
                type: 'number',
                description:
                  '方角（度、0 以上 360 未満。0 が正面、90 が右）。layout が manual のときだけ必須、それ以外では書かない',
              },
              distance: {
                type: 'number',
                description:
                  '距離 m（1〜20）。layout が manual のときだけ必須、それ以外では書かない',
              },
              rotation: {
                type: 'object',
                description:
                  '向き（度、x・y・z それぞれ -180〜180、既定 0）。自転するときはこの向きから回る。heart・star・crescent・gem・coin・flower・arrow・fish・bird・daruma・treasureChest・snowman・trophy・house・car は 0 で表が体験する人（中心）を向き、この値はそこからの回転になる（人に向けるために y を書かない）。arrow は 0 で右（→）を指し、z で回す（体験する人から見て正の値で左回り。90 で上、180 で左、-90 で下）。案内に使う矢印は spin を false にする（自転すると指す向きが変わる）。fish（魚）・bird（鳥）は 0 で頭が右を向き、左向きにするには y を 180 にする（z を 180 にすると逆さになる）。泳ぐ・飛ぶように見せるときは spin を false にする（自転するとその場で回ってしまう）',
                properties: {
                  x: { type: 'number' },
                  y: { type: 'number' },
                  z: { type: 'number' },
                },
                required: ['x', 'y', 'z'],
              },
              spin: {
                type: 'boolean',
                description: '自転するか（既定 true）。false ならその向きで止まる',
              },
              glow: {
                type: 'boolean',
                description:
                  '光らせるか（既定 false）。true なら自分の色で強く光り、周りに同じ色の光の輪が出る。夜・暗い背景の物や、見つけるゲームで目立たせたい物に使う。書き直すときに省くと光らなくなるので、光らせていた物には書き続ける',
              },
              orbit: {
                type: 'string',
                enum: [...OBJECT_ORBITS],
                description:
                  '体験する人の周りを、同じ距離・高さのまま、正面から右へ回り続ける（省略は回らない）。slow は 120 秒・normal は 60 秒・fast は 30 秒で 1 周。azimuth や layout の位置から始まる。飛ぶ鳥・泳ぐ魚・惑星のような物や、動く的を探す見つけるゲームに使う。回る物は見つめても見つからない（押して見つける）。速さの違う物・回らない物とは途中で重なるので、height か distance を変える。書き直すときに省くと止まるので、回していた物には書き続ける',
              },
              motion: {
                type: 'string',
                enum: [...OBJECT_MOTIONS],
                description:
                  '揺れ方（省略は float）。float はふわふわ浮き沈みする・bounce は弾む（子ども向け・元気な物）・sway は左右に傾いて揺れる（ベル・風船・花・だるま）・pulse は大きさが脈打つ（ハート・押してほしい物）・still は置いた高さから動かない（床に置いた物・落ち着いた展示・商品）。still でも自転は止まらないので、止めて見せるときは spin も false にする。幅・速さは選べない。書き直すときに省くと浮き沈みに戻るので、付けていた物には書き続ける',
              },
              decoy: {
                type: 'boolean',
                description:
                  '見つけるゲームのはずれにするか（既定 false）。見つけるゲームが ON のときだけ効く。押すと首を振って × が付き、見つけた数に入らない。はずれが 1 つでもあると、押した物だけが答えになり（見つめる・近づくでは見つからない）、照準は出ない。探す物（はずれでない物）を 1 つ以上残す。書き直すときに省くと探す物に戻るので、はずれの物には書き続ける',
              },
              info: {
                type: ['object', 'null'],
                description: OBJECT_INFO_DESCRIPTION,
                properties: {
                  heading: { type: 'string' },
                  text: { type: 'string' },
                  photo: { type: 'string' },
                },
                required: ['heading', 'text'],
              },
            },
            required: ['shape', 'color', 'label'],
          },
        },
        layout: {
          type: 'object',
          description:
            '配置の型。ring（周りに等間隔）/ arc（正面を中心に width 度の弧。30〜330）/ front（正面の 60 度の弧）/ scatter（seed の乱数でばらばら。0〜999999 の整数）/ spiral（らせん。1 つ目を正面の低い所に置き、書いた順に右へ一周しながら高い所へ昇る。年表・成長の記録・手順・物語など順番のある内容に向く。height を書いた物はその高さになるので、昇らせるなら書かない）/ manual（オブジェクトごとに azimuth と distance）。distance は manual 以外で共通の距離 m（1〜20）',
          properties: {
            type: { type: 'string', enum: [...LAYOUT_TYPES] },
            distance: { type: 'number' },
            width: { type: 'number' },
            seed: { type: 'integer' },
          },
          required: ['type'],
        },
        lp: LP_SCHEMA,
        ui: {
          type: 'object',
          description:
            '体験中の画面の部品。none（出さない）/ top（上）/ bottom（下）。体験に要るものだけ出す。センサー・カメラが使えないときの案内は常に下に出る',
          properties: {
            compass: {
              type: 'string',
              enum: ['none', 'top', 'bottom'],
              description: '方角の目盛り',
            },
            viewToggle: {
              type: 'string',
              enum: ['none', 'top', 'bottom'],
              description:
                'カメラと 360 度背景の切り替え。体験は 360 度背景から始まり、これの「カメラ」を押したときだけカメラを使う。none にするとカメラは使えない',
            },
            sound: {
              type: 'string',
              enum: ['none', 'top', 'bottom'],
              description:
                '音のオン・オフ。立体音響・花火・環境音・押したときの音・クリアの音のどれかがあるときだけ出せる',
            },
            recenter: {
              type: 'string',
              enum: ['none', 'top', 'bottom'],
              description: '中央に戻って正面をそろえるボタン',
            },
            counter: {
              type: 'string',
              enum: ['none', 'top', 'bottom'],
              description: '見つけた数。見つけるゲームが ON のときだけ出せる',
            },
            reticle: {
              type: 'boolean',
              description: '画面中央の照準。見つけるゲームが ON のときだけ出せる',
            },
            photo: {
              type: 'string',
              enum: ['none', 'top', 'bottom'],
              description:
                '撮影ボタン（記念撮影）。押すとオブジェクトと背景の写真を撮り、保存・共有できる。どの機能とも組み合わせられる。省くと前の値が残る（消すときは none を書く）',
            },
            photoCaption: {
              type: 'string',
              description:
                '撮影ボタンで撮った写真の下に帯を付けて入れる文字（0〜30 文字、改行なし。イベント名・店名・ハッシュタグなど）。帯は LP の開始ボタンの色と書体になる。photo が top か bottom のときだけ書ける。省くと前の値が残る（消すときは "" を書く）',
            },
            photoDate: {
              type: 'boolean',
              description:
                '撮影ボタンで撮った写真の下に、撮った日の日付（「2026.12.25」の形。体験する人の端末の日付）を自動で入れるか。写真の文字があれば、その下に小さく並ぶ。枠があれば枠の下のふちに入る。日付の形・色・大きさ・場所は選べない。photo が top か bottom のときだけ効く。省くと前の値が残る（やめるときは false を書く）',
            },
            photoQr: {
              type: 'boolean',
              description:
                '撮影ボタンで撮った写真の下に、この AR のページを開く QR コードを入れるか。写真を見た人が読み取って体験できる。帯（枠があれば枠の下のふち）の右に入り、写真の文字と日付はその左に並ぶ。写真の文字が無ければ「QR コードから体験できます」が入る。https:// で公開したページで撮ったときだけ入る。photo が top か bottom のときだけ効く。省くと前の値が残る（やめるときは false を書く）',
            },
            photoFrame: {
              type: 'string',
              enum: [...PHOTO_FRAMES],
              description:
                '撮影ボタンで撮った写真のまわりに付ける飾り枠（none なし・white 白いふち・instant 下が広い白いふちのインスタント写真風・color LP の開始ボタンの色のふち・confetti 白いふちに紙吹雪・gold 生成りのふちに金の二重線・sakura 桃色のふちに桜の花・snow 水色のふちに雪の結晶・hearts 桃色のふちにハート・stars 紺のふちに星・maple 生成りのふちに紅葉・halloween 紫のふちにかぼちゃとコウモリ・seigaiha 青い波を重ねた和柄の青海波・balloons 水色のふちに風船）。写真の文字は帯の代わりに枠の下のふちに入る。photo が top か bottom のときだけ効く。省くと前の値が残る（消すときは none を書く）',
            },
          },
          required: ['compass', 'viewToggle', 'sound', 'recenter', 'counter', 'reticle'],
        },
        features: {
          type: 'object',
          properties: {
            findGame: {
              type: 'boolean',
              description: '見つけるゲーム（見つめる・タップ・近づく）',
            },
            spatialAudio: { type: 'boolean', description: '見つけていないものが鳴る立体音響' },
            fireworks: {
              type: 'boolean',
              description:
                '空をタップすると花火、全部見つけると連発。光の筋が昇り、丸・輪・しだれ・ハート・星の形で順に開く（形は選べない）',
            },
            fireworkColors: FIREWORK_COLORS_SCHEMA,
            walking: { type: 'boolean', description: '歩数（PC は W・S キー）で前後に移動' },
            ambient: AMBIENT_SCHEMA,
            completion: COMPLETION_SCHEMA,
            tap: {
              type: 'string',
              enum: [...TAP_BURSTS],
              description:
                '押したときの演出。オブジェクトを押すと（見つけるゲームでは、見つめて・近づいて見つけたときも）その物から粒が弾ける。none（出さない）/ confetti（紙吹雪）/ sparkle（きらめき）/ hearts（ハート）/ stars（星）/ petals（桜の花びら）/ notes（音符）。色は自動で決まり（petals はいつも桜色、ほかは置いたオブジェクトの色）、選べない。省くと前の値が残る（消すときは none を書く）',
            },
            entrance: {
              type: 'string',
              enum: [...ENTRANCES],
              description:
                '登場のしかた。体験が始まるとき、オブジェクトが正面に近い物から順に、この動きで現れる。pop（ふくらむ）/ drop（空から降ってきて一度弾む）/ rise（下から浮き上がる）/ spin（くるっと 1 回転しながら大きくなる）/ none（動きなし。最初から全部出す）。全部の物が同じ動きになる。一度も書いていなければ pop。省くと前の値が残る',
            },
            findOrder: {
              type: 'boolean',
              description:
                '見つけるゲームで、objects に書いた順にしか見つからないようにするか。true なら、ラベルの頭に 1 からの番号が自動で付き（label に番号を書かない）、次の番号の物だけが見つかる。はずれ（decoy）とは一緒に使えない。見つけるゲームが ON のときだけ効く。省くと前の値が残る（やめるときは false を書く。見つけるゲームを OFF にした・はずれを混ぜた書き出しでは残らない）',
            },
            hideNames: {
              type: 'boolean',
              description:
                '見つけるゲームで、見つけるまで物の名前を隠すか。true なら、始めはどのラベルも「？」になり（findOrder と一緒なら番号だけ）、見つけると名前が出る。はずれ（decoy）とも一緒に使え、押すと「× 名前」になる。label にはいつもどおり名前を書く。見つけるゲームが ON のときだけ効く。省くと前の値が残る（やめるときは false を書く。見つけるゲームを OFF にした書き出しでは残らない）',
            },
            findHint: {
              type: 'boolean',
              description:
                '見つけるゲームで、20 秒の間 1 つも見つからないとき、残りの物がどちらにあるかを矢印と文で知らせるか（ヒント）。いま見ている向きにいちばん近い物（findOrder と一緒なら次の番号の物）を 1 つ教え、見つけると消えて、また 20 秒数える。見つけるゲームが ON で、はずれ（decoy）が無いときだけ効く。省くと前の値が残る（やめるときは false を書く。見つけるゲームを OFF にした・はずれを混ぜた書き出しでは残らない）',
            },
            clearScene: {
              type: 'string',
              enum: ['none', ...SCENE_IDS],
              description:
                '見つけるゲームで全部見つけたときに、背景をどの景色に変えるか（景色の id）。背景がゆっくり暗くなり、その景色になって明るくなる。none は変えない。background と同じ景色は書けない。見つけるゲームが ON のときだけ効く。省くと前の値が残る（やめるときは none を書く。見つけるゲームを OFF にした・背景を同じ景色にした書き出しでは残らない）',
            },
            sceneTour: {
              type: 'array',
              maxItems: MAX_TOUR_SCENES,
              items: { type: 'string', enum: [...SCENE_IDS] },
              description:
                '景色めぐり。体験する人が画面の「‹」「›」で順に移れる、background の次からの景色（景色の id を 0〜3 個、行く順に）。同じ景色を 2 つ書けず、background と同じ景色も書けない。置いた物は、どの景色でも同じ場所にある。効いている clearScene とは一緒に使えない。省くと前の並びが残る（やめるときは [] を書く。background に選んだ景色は除かれ、効く clearScene を書いた書き出しでは残らない）',
            },
            pickUp: {
              type: 'boolean',
              description:
                '物を押すと目の前に来て、なぞって回しながら見られるようにするか（手に取って見る）。もう一度押すと元の場所へ戻る。押すと出る説明（info）の無い物は、どれも手に取れる。見つけるゲームが OFF のときだけ効く。省くと前の値が残る（やめるときは false を書く。見つけるゲームを ON にした書き出しでは残らない）',
            },
            autoLook: {
              type: 'boolean',
              description:
                'しばらく触らないと、景色がゆっくり右へ回って周りを見せるようにするか（自動で見回す）。PC・店頭の画面・サイトの埋め込みなど、ドラッグで見回す画面で 360 度背景が出ているときだけ働き、触ると止まる。sceneTour もあれば、回っている間は 20 秒ごとに次の景色へ進む。スマホを傾けて見ているとき・カメラの映像が背景のときは回らない。見つけるゲームが OFF のときだけ効く。省くと前の値が残る（やめるときは false を書く。見つけるゲームを ON にした書き出しでは残らない）',
            },
            linkLine: {
              type: 'boolean',
              description:
                '置いた物どうしを、objects の順に点の線でつなぐか。1 つ目から最後まで順につなぎ、最後と 1 つ目はつながない。周りを回る物（orbit）と、見つけるゲームのはずれ（decoy）は飛ばす。見つけるゲームが ON なら、隣り合う 2 つを両方見つけたときにその間がつながる。年表・道順・路線・手順・星座のように順番やつながりを見せる体験で使う。色は物の色から自動で決まる。省くと前の値が残る（やめるときは false を書く）',
            },
            ambientSound: {
              type: 'string',
              enum: [...AMBIENT_SOUNDS],
              description:
                '環境音。体験の間、景色に合う音を小さく流し続ける。none（流さない）/ waves（波。海辺・港）/ rain（雨）/ wind（風。雲の上・草原・雪景色・砂漠・遺跡）/ birds（小鳥。昼の森・草原・庭・桜並木）/ insects（虫の声。夏や秋の夜・星空）/ underwater（水の中。泡の音）/ stream（川のせせらぎ。和の庭・竹林・川辺・渓流・温泉）/ fire（たき火。暖炉のある部屋・たいまつ・キャンプ）/ cicadas（セミの声。夏の昼・田んぼ）/ windchime（風鈴。和室・夏の涼しさ）。この製品のために作った短い曲（景色ではなく題材に合わせて選ぶ）は musicbox（オルゴール。誕生日・記念日・思い出・子ども向け）/ matsuri（お祭りの太鼓。夏祭り・縁日・和の催し）/ sleigh（冬の鈴。クリスマス・冬のセール）。曲名のある曲・歌・音声ファイルは流せない。流すときは ui.sound も top か bottom にして、体験する人が消せるようにする。省くと前の値が残る（消すときは none を書く）',
            },
            tapSound: {
              type: 'string',
              enum: [...TAP_SOUNDS],
              description:
                '押したときの音。物を押すと（見つけるゲームでは、見つめて・近づいて見つけたときも）その物から 1 回鳴る。none（鳴らさない）/ pop（ポン。子ども向け・ポップな体験）/ bell（ベル。お祝い・クリスマス）/ sparkle（キラキラ。宝石・星・魔法）/ water（水のしずく。海・水辺）/ drum（太鼓。祭り・和の体験）/ koto（琴。和の体験・お正月）/ coin（ゲームのコイン。見つけるゲーム・宝探し）。高さは置いた順に自動で変わり（太鼓は同じ高さ）、選べない。省くと前の値が残る（消すときは none を書く）',
            },
            clearSound: {
              type: 'string',
              enum: [...CLEAR_SOUNDS],
              description:
                'クリアの音。見つけるゲームで全部見つけたときに、お祝いの音が 1 回鳴る。none（鳴らさない）/ fanfare（ファンファーレ。宝探し・ゲーム・子ども向け）/ chime（お祝いの鐘。お祝い・クリスマス・上品な体験）/ taiko（和太鼓。祭り・お正月・和の体験）。見つけるゲームが ON のときだけ効く。省くと前の値が残る（消すときは none を書く。見つけるゲームを OFF にした書き出しでは残らない）',
            },
          },
          required: ['findGame', 'spatialAudio', 'fireworks', 'walking'],
        },
        preset: {
          type: 'string',
          enum: [...PRESET_IDS],
          description: 'どのプリセットから始めたか（ユーザーが選んだもの）',
        },
      },
      required: ['title', 'description', 'background', 'objects', 'layout', 'features', 'lp', 'ui'],
    },
  },
  {
    name: SET_IMAGE_TRACKING_CONFIG,
    description:
      '画像トラッキング（かざす画像にスマホを向けると、画像の上に中身が現れる）の AR ページの設定を丸ごと渡して書き出す。サーバーが検証し、問題があればエラーの内容を返すので直して呼び直す。書き出すとユーザーの画面のプレビューが更新される。方向性を確認する途中で何度呼んでもよい。360 度の AR を書き出していたプロジェクトでは、ユーザーの確認を取ってから呼ぶ（呼ぶと画像トラッキングに切り替わる）。',
    input_schema: {
      type: 'object',
      properties: {
        preset: {
          type: 'string',
          enum: [...IMAGE_TRACKING_PRESET_IDS],
          description: 'どのプリセットから始めたか（ユーザーが選んだもの）',
        },
        title: {
          type: 'string',
          description: 'ページのタイトル（1〜40 文字。ブラウザのタブと一覧に出る）',
        },
        description: {
          type: 'string',
          description: 'ページの説明文（0〜200 文字。ページの情報として埋め込み、LP には出さない）',
        },
        target: {
          type: 'object',
          description:
            'かざす画像。file は purpose: "target" のカードでアップロードした画像の名前（例 "image-1.jpg"）だけ。縦長は中央の 3:4、横長は中央の 4:3 で認識する',
          properties: {
            file: { type: 'string', pattern: '^image-[1-9][0-9]*\\.(jpg|png)$' },
            showOnPc: { type: 'boolean', description: SHOW_ON_PC_DESCRIPTION },
          },
          required: ['file'],
        },
        parts: {
          type: 'array',
          description:
            '画像の上に出す部品（1〜20 個）。動画・キャラクター・ページ送り・ナレーションはそれぞれ 1 つまで、リンクは解説カードとリンクのボタンを合わせて 3 個まで',
          items: {
            type: 'object',
            description:
              '種類ごとに括弧内の項目はすべて必須（置き場所の x・y・z・size・tilt・appear も必須）。video（file・fitImage 画像全体にぴったり重ねるか・loop くり返すか。fitImage が true なら置き場所は画像に合わせる）/ image（file。purpose: "lp" でアップロードした画像）/ shape（shape・color・spin 自転するか。arrow は右（→）だけを指し、向きは変えられない。案内に使う矢印は spin を false にする（自転すると指す向きが変わる）。fish（魚）・bird（鳥）も右を向く（変えられない）。orbit で回すと、頭を進む向き（反時計回り）に向けて泳ぐ・飛ぶ（spin を false にする。true だとその場で自転する）。画像の面にいつも立ち（tilt でも変わらない）、壁のポスターのように正面から見る画像では上の縁しか見えず魚・鳥と分からないので、机に置くなど斜め上から見る画像でだけ使う）/ text（text 1〜30 文字の 1 行・color）/ card（heading 1〜30 文字・text 0〜200 文字・links 0〜3 個の { label 1〜20 文字, url }・color 地の色・textColor。file は任意で、カードに載せる画像）/ character（media image = 透過 PNG で弾むように動く・greenScreen = グリーンバックの MP4 で緑を抜く、file、lines 吹き出しの文（image では 1〜3 個 各 1〜60 文字）。voice は任意で声の MP3。greenScreen では lines を空にし voice を書かない）/ link（label 1〜20 文字・url・color ボタンの色・textColor）/ slides（files ページにする画像 2〜10 枚。purpose: "lp" でアップロードした画像の名前を見せる順に並べる。左右のボタンでページを送る）/ narration（file 声の MP3。画面には出ない声だけの部品で、見つけたら 1 回だけ流れる。置き場所は使わないので x・y・z 0、size 0.5、tilt 0、appear instant と書く）。url はユーザーがこの会話で書いた https:// の URL をそのまま使う（作らない・書き換えない）',
            properties: {
              type: { type: 'string', enum: [...PART_TYPES] },
              file: { type: 'string' },
              files: { type: 'array', items: { type: 'string' } },
              fitImage: { type: 'boolean' },
              loop: { type: 'boolean' },
              shape: { type: 'string', enum: [...OBJECT_SHAPES] },
              color: color,
              textColor: color,
              spin: { type: 'boolean' },
              text: { type: 'string' },
              heading: { type: 'string' },
              label: { type: 'string' },
              url: { type: 'string' },
              links: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { label: { type: 'string' }, url: { type: 'string' } },
                  required: ['label', 'url'],
                },
              },
              media: { type: 'string', enum: ['image', 'greenScreen'] },
              lines: { type: 'array', items: { type: 'string' } },
              voice: { type: 'string', pattern: '^audio-[1-9][0-9]*\\.mp3$' },
              info: {
                type: ['object', 'null'],
                description: INFO_DESCRIPTION,
                properties: {
                  heading: { type: 'string' },
                  text: { type: 'string' },
                  photo: { type: 'string' },
                },
                required: ['heading', 'text'],
              },
              ...PLACEMENT_PROPERTIES,
            },
            required: ['type', ...PLACEMENT_REQUIRED],
          },
        },
        features: {
          type: 'object',
          properties: {
            fireworks: {
              type: 'boolean',
              description:
                '花火（画像を見つけたときに打ち上げ、見ている間は数秒ごとに上がる）。丸・輪・しだれ・ハート・星の形で順に開く（形は選べない）',
            },
            fireworkColors: FIREWORK_COLORS_SCHEMA,
            ambient: AMBIENT_SCHEMA,
            tap: {
              type: 'object',
              description:
                'タップの演出（省略は出さない）。画像が見えている間に画面を押すと、画像の上から粒が降る。type は none（出さない）/ confetti（紙吹雪）/ sparkle（きらめき）/ hearts（ハート）/ stars（星）。none 以外では colors が必須で、色は 1〜3 色。none では colors を書かない',
              properties: {
                type: { type: 'string', enum: ['none', ...TAP_TYPES] },
                colors: { type: 'array', items: color },
              },
              required: ['type'],
            },
            foundLight: {
              type: 'string',
              enum: [...FOUND_LIGHTS],
              description: FOUND_LIGHT_DESCRIPTION,
            },
            pickUp: { type: 'boolean', description: PART_PICK_UP_DESCRIPTION },
            tapSound: {
              type: 'string',
              enum: [...TAP_SOUNDS],
              description: PART_TAP_SOUND_DESCRIPTION,
            },
            ambientSound: {
              type: 'string',
              enum: [...AMBIENT_SOUNDS],
              description: PART_AMBIENT_SOUND_DESCRIPTION,
            },
          },
          required: ['fireworks', 'ambient'],
        },
        lp: LP_SCHEMA,
        ui: {
          type: 'object',
          description: '体験中の画面の部品。none（出さない）/ top（上）/ bottom（下）',
          properties: {
            sound: {
              ...POSITION,
              description:
                '音のオン・オフ。動画・ナレーション・声のあるキャラクター・押したときの音（features.tapSound）・環境音（features.ambientSound）のどれかがあるときだけ出せる',
            },
          },
          required: ['sound'],
        },
      },
      required: ['preset', 'title', 'description', 'target', 'parts', 'features', 'lp', 'ui'],
    },
  },
];

/** Claude Code の経路の set_image_tracking_config の入力（arType はサーバーが付ける） */
export const ImageTrackingInput = ImageTrackingConfigSchema.omit({ arType: true });

const OptionInput = z.object({
  label: z.string().min(1).max(40),
  value: z.string().min(1).max(40),
});
const OptionsInput = z.array(OptionInput).max(8);
const SampledOptionsInput = z
  .array(
    OptionInput.extend({
      colors: z.array(Color).min(1).max(MAX_SAMPLE_COLORS).optional().describe(COLORS_DESCRIPTION),
    }),
  )
  .max(8);

export const QuestionInput = z.object({
  text: z.string().min(1).max(200),
  options: SampledOptionsInput,
  multiple: z.boolean(),
  allowText: z.boolean(),
  image: z.boolean().optional(),
  purpose: z.enum(UPLOAD_PURPOSES).optional().describe(PURPOSE_DESCRIPTION),
  questions: z
    .array(
      z.object({
        label: z.string().min(1).max(20).describe(PART_DESCRIPTIONS.label),
        text: z.string().trim().min(1).max(200).describe(PART_DESCRIPTIONS.text),
        options: OptionsInput.describe(PART_DESCRIPTIONS.options),
        multiple: z.boolean().describe(PART_DESCRIPTIONS.multiple),
        allowText: z.boolean().describe(PART_DESCRIPTIONS.allowText),
      }),
    )
    .min(2)
    .max(4)
    .optional()
    .describe(PART_DESCRIPTIONS.questions),
});

// 値が重なると、どれを選んだのか分からない（片方を押すと両方が選ばれ、先の選択肢の文が答えになる）
const answerable = ({ options, allowText }: Pick<QuestionPart, 'options' | 'allowText'>) =>
  (options.length > 0 || allowText) && new Set(options.map((o) => o.value)).size === options.length;

const COLOR_CODE = /#[0-9A-Fa-f]{6}/;

/** 見本の色が付いた質問の文に色コードがあるか。答えの吹き出しにも出るので、指示だけに頼らずに断る（docs/specs/color-choice-samples.md の R2） */
const showsColorCode = (text: string, options: QuestionOption[]) =>
  options.some((o) => o.colors !== undefined) &&
  [text, ...options.map((o) => o.label)].some((t) => COLOR_CODE.test(t));

/** 形の見本が付く質問の文に、形の値があるか。色コードと同じ理由で断る（docs/specs/shape-choice-samples.md の R2） */
const showsShapeValue = (text: string, options: QuestionOption[]) =>
  offersShapes(options) && [text, ...options.map((o) => o.label)].some((t) => t.includes('shape-'));

/** 形の見本が付くまとめた質問の文（前置き・見出し・質問文・選択肢）に、形の値があるか。同じ理由で断る（docs/specs/first-card-shape-samples.md の R3） */
const bundleShowsShapeValue = (text: string, parts: QuestionPart[]) =>
  parts.some((p) => offersShapes(p.options)) &&
  [text, ...parts.flatMap((p) => [p.label, p.text, ...p.options.map((o) => o.label)])].some((t) =>
    t.includes('shape-'),
  );

/** 演出の見本が付く質問の文に、演出の値の前置きがあるか。同じ理由で断る（docs/specs/ambient-choice-samples.md の R2） */
const showsAmbientValue = (text: string, options: QuestionOption[]) =>
  options.some((o) => sampleAmbient(o.value) !== undefined) &&
  [text, ...options.map((o) => o.label)].some((t) => t.includes('particle-'));

/** 演出の見本を、複数選べる質問で出そうとしているか。1 つの AR に入る演出は 1 種類で、どれを書き出すか決まらない（同 R2） */
const mixesAmbients = (options: QuestionOption[], multiple: boolean) =>
  multiple && options.some((o) => sampleAmbient(o.value) !== undefined);

/** 模様の見本が付く質問の文に、模様の値の前置きがあるか。同じ理由で断る（docs/specs/pattern-choice-samples.md の R2） */
const showsPatternValue = (text: string, options: QuestionOption[]) =>
  options.some((o) => samplePattern(o.value) !== undefined) &&
  [text, ...options.map((o) => o.label)].some((t) => t.includes('pattern-'));

/** 模様の見本を、複数選べる質問か、色の見本と一緒に出そうとしているか。敷ける模様は 1 種類で、色はボタンの色に決まる（同 R2） */
const mixesPatterns = (options: QuestionOption[], multiple: boolean) =>
  options.some((o) => samplePattern(o.value) !== undefined && (multiple || o.colors !== undefined));

/** 写真の枠の見本が付く質問の文に、枠の値の前置きがあるか。同じ理由で断る（docs/specs/photo-frame-choice-samples.md の R2） */
const showsPhotoFrameValue = (text: string, options: QuestionOption[]) =>
  options.some((o) => samplePhotoFrame(o.value) !== undefined) &&
  [text, ...options.map((o) => o.label)].some((t) => t.includes('frame-'));

/** 写真の枠の見本を、複数選べる質問か、色の見本と一緒に出そうとしているか。付けられる枠は 1 つで、枠の色は選べない（同 R2） */
const mixesPhotoFrames = (options: QuestionOption[], multiple: boolean) =>
  options.some(
    (o) => samplePhotoFrame(o.value) !== undefined && (multiple || o.colors !== undefined),
  );

/** 並べ方の見本が付く質問の文に、型の値の前置きがあるか。同じ理由で断る（docs/specs/layout-choice-samples.md の R2） */
const showsLayoutValue = (text: string, options: QuestionOption[]) =>
  options.some((o) => sampleLayout(o.value) !== undefined) &&
  [text, ...options.map((o) => o.label)].some((t) => t.includes('layout-'));

/** 並べ方の見本を、複数選べる質問か、色の見本と一緒に出そうとしているか。並べ方は 1 つで、色は無い（同 R2） */
const mixesLayouts = (options: QuestionOption[], multiple: boolean) =>
  options.some((o) => sampleLayout(o.value) !== undefined && (multiple || o.colors !== undefined));

/** 季節・行事の見本が付く質問の文に、セットの値の前置きがあるか。同じ理由で断る（docs/specs/season-choice-samples.md の R2） */
const showsSeasonValue = (text: string, options: QuestionOption[]) =>
  options.some((o) => sampleSeason(o.value) !== undefined) &&
  [text, ...options.map((o) => o.label)].some((t) => t.includes('season-') || COLOR_CODE.test(t));

/** 季節・行事の見本を、複数選べる質問か、色の見本と一緒に出そうとしているか。もう一方の AR の種類の見本と混ぜているか。当てるセットは 1 つで、色もセットで決まる（同 R2） */
const mixesSeasons = (options: QuestionOption[], multiple: boolean) => {
  const seasons = options.flatMap((o) => sampleSeason(o.value) ?? []);
  return (
    options.some(
      (o) => sampleSeason(o.value) !== undefined && (multiple || o.colors !== undefined),
    ) || new Set(seasons.map((s) => s.parts)).size > 1
  );
};

/** LP の部品の見本が付く質問の文に、部品の値の前置きがあるか。同じ理由で断る（docs/specs/lp-part-choice-samples.md の R2） */
const showsLpPartValue = (text: string, options: QuestionOption[]) =>
  options.some((o) => sampleLpPart(o.value) !== undefined) &&
  [text, ...options.map((o) => o.label)].some((t) => t.includes('lpblock-'));

/** LP の部品の見本を、色の見本と一緒に出そうとしているか。部品に色は無い（同 R2）。いくつか足せるので、複数選べてよい */
const mixesLpParts = (options: QuestionOption[]) =>
  options.some((o) => sampleLpPart(o.value) !== undefined && o.colors !== undefined);

/** 揺れ方の見本が付く質問の文に、揺れ方の値の前置きがあるか。同じ理由で断る（docs/specs/motion-choice-samples.md の R2） */
const showsMotionValue = (text: string, options: QuestionOption[]) =>
  options.some((o) => sampleMotion(o.value) !== undefined) &&
  [text, ...options.map((o) => o.label)].some((t) => t.includes('motion-'));

/** 揺れ方の見本を、複数選べる質問か、色の見本と一緒に出そうとしているか。1 つの物の揺れ方は 1 つで、色は無い（同 R2） */
const mixesMotions = (options: QuestionOption[], multiple: boolean) =>
  options.some((o) => sampleMotion(o.value) !== undefined && (multiple || o.colors !== undefined));

/** 登場の見本が付く質問の文に、登場の値の前置きがあるか。同じ理由で断る（docs/specs/entrance-choice-samples.md の R3） */
const showsEntranceValue = (text: string, options: QuestionOption[]) =>
  options.some((o) => sampleEntrance(o.value) !== undefined) &&
  [text, ...options.map((o) => o.label)].some((t) => ENTRANCE_PREFIXES.some((p) => t.includes(p)));

/** 登場の見本を、複数選べる質問か、色の見本と一緒に出そうとしているか。1 つの物の登場のしかたは 1 つで、色は無い（同 R3） */
const mixesEntrances = (options: QuestionOption[], multiple: boolean) =>
  options.some(
    (o) => sampleEntrance(o.value) !== undefined && (multiple || o.colors !== undefined),
  );

/** LP の見出しの飾り・開始ボタンの動きの見本が付く質問の文に、値の前置きがあるか。同じ理由で断る（docs/specs/lp-accent-choice-samples.md の R4） */
const showsLpAccentValue = (text: string, options: QuestionOption[]) =>
  options.some((o) => sampleLpAccent(o.value) !== undefined) &&
  [text, ...options.map((o) => o.label)].some((t) => LP_ACCENT_PREFIXES.some((p) => t.includes(p)));

/** 飾り・動きの見本を、複数選べる質問か、色の見本や、もう一方の見本と一緒に出そうとしているか。どちらも 1 つで、混ぜると片方しか決まらない（同 R4） */
const mixesLpAccents = (options: QuestionOption[], multiple: boolean) => {
  const accents = options.flatMap((o) => sampleLpAccent(o.value) ?? []);
  return (
    options.some(
      (o) => sampleLpAccent(o.value) !== undefined && (multiple || o.colors !== undefined),
    ) || new Set(accents.map((a) => a.field)).size > 1
  );
};

/** 押したときの演出の見本が付く質問の文に、値の前置きがあるか。同じ理由で断る（docs/specs/tap-choice-samples.md の R4） */
const showsTapValue = (text: string, options: QuestionOption[]) =>
  options.some((o) => sampleTap(o.value) !== undefined) &&
  [text, ...options.map((o) => o.label)].some((t) => TAP_PREFIXES.some((p) => t.includes(p)));

/** 押したときの演出の見本を、複数選べる質問か、色の見本と一緒に出そうとしているか。もう一方の種類の見本と混ぜているか。付けられる演出は 1 つで、色は別に決める（同 R4） */
const mixesTaps = (options: QuestionOption[], multiple: boolean) => {
  const taps = options.flatMap((o) => sampleTap(o.value) ?? []);
  return (
    options.some((o) => sampleTap(o.value) !== undefined && (multiple || o.colors !== undefined)) ||
    new Set(taps.map((t) => t.field)).size > 1
  );
};

/** 見つけたときの光の見本が付く質問の文に、値の前置きがあるか。同じ理由で断る（docs/specs/found-light-choice-samples.md の R4） */
const showsFoundLightValue = (text: string, options: QuestionOption[]) =>
  options.some((o) => sampleFoundLight(o.value) !== undefined) &&
  [text, ...options.map((o) => o.label)].some((t) => t.includes(FOUND_LIGHT_PREFIX));

/** 見つけたときの光の見本を、複数選べる質問か、色の見本と一緒に出そうとしているか。付けられる光は 1 つで、色は選べない（同 R4） */
const mixesFoundLights = (options: QuestionOption[], multiple: boolean) =>
  options.some(
    (o) => sampleFoundLight(o.value) !== undefined && (multiple || o.colors !== undefined),
  );

/** 聞いて選ぶ環境音の質問の文に、音の値の前置きがあるか。同じ理由で断る（docs/specs/sound-choice-samples.md の R4） */
const showsSoundValue = (text: string, options: QuestionOption[]) =>
  options.some((o) => sampleSound(o.value) !== undefined) &&
  [text, ...options.map((o) => o.label)].some((t) => t.includes('sound-'));

/** 聞いて選ぶ環境音を、複数選べる質問か、色の見本と一緒に出そうとしているか。流せる音は 1 つで、音に色は無い（同 R4） */
const mixesSounds = (options: QuestionOption[], multiple: boolean) =>
  options.some((o) => sampleSound(o.value) !== undefined && (multiple || o.colors !== undefined));

/** 聞いて選ぶ押したときの音の質問の文に、音の値の前置きがあるか。同じ理由で断る（docs/specs/tap-sound-choice-samples.md の R3） */
const showsTapSoundValue = (text: string, options: QuestionOption[]) =>
  options.some((o) => sampleTapSound(o.value) !== undefined) &&
  [text, ...options.map((o) => o.label)].some((t) => t.includes('tapsound-'));

/** 聞いて選ぶ押したときの音を、複数選べる質問か、色の見本と一緒に出そうとしているか。付けられる音は 1 つで、音に色は無い（同 R3） */
const mixesTapSounds = (options: QuestionOption[], multiple: boolean) =>
  options.some(
    (o) => sampleTapSound(o.value) !== undefined && (multiple || o.colors !== undefined),
  );

/** 見た目の見本が付く質問の文に、セットの値の前置きか色コードがあるか。同じ理由で断る（docs/specs/look-choice-samples.md の R2） */
const showsLookValue = (text: string, options: QuestionOption[]) =>
  options.some((o) => sampleTheme(o.value) !== undefined) &&
  [text, ...options.map((o) => o.label)].some((t) => t.includes('look-') || COLOR_CODE.test(t));

/** 見た目の見本を、複数選べる質問か、色の見本と一緒に出そうとしているか。Claude に渡る値が食い違い、どれを書き出すか決まらない（docs/specs/look-choice-samples.md の R4） */
const mixesLooks = (options: QuestionOption[], multiple: boolean) =>
  options.some((o) => sampleTheme(o.value) !== undefined && (multiple || o.colors !== undefined));

/** 型の見本が付く質問の文に、プリセットの値の前置きがあるか。同じ理由で断る（docs/specs/preset-choice-samples.md の R2） */
const showsPresetValue = (text: string, options: QuestionOption[]) =>
  options.some((o) => samplePreset(o.value) !== undefined) &&
  [text, ...options.map((o) => o.label)].some((t) => t.includes('preset-'));

/**
 * ask_user の入力を検証して質問にする。選択肢も記述欄も無い質問は答えられないので受け付けない（画像のカードを除く）。
 * まとめた質問の前置きに選択肢などが付いていたら、どちらに答えるのか分からないので受け付けない
 */
export function parseQuestion(id: string, input: unknown): Question | null {
  const result = QuestionInput.safeParse(input);
  if (!result.success) return null;
  const { text, options, multiple, allowText, image, purpose, questions } = result.data;
  if (questions !== undefined) {
    const plain =
      text.trim().length > 0 && options.length === 0 && !multiple && !allowText && image !== true;
    const labels = questions.map((q) => q.label.trim());
    if (!plain || !validLabels(labels) || !questions.every(answerable)) return null;
    const parts = questions.map(({ text, options, multiple, allowText }, i) => ({
      label: labels[i] as string,
      text,
      options,
      multiple,
      allowText,
    }));
    if (bundleShowsShapeValue(text, parts)) return null;
    return { id, text, options: [], multiple: false, allowText: false, image: false, parts };
  }
  if (image === true) {
    // 用途で受け付ける上限が違うので、書き忘れは推し量らずに直させる
    if (purpose === undefined) return null;
    const skip = skipOption(purpose);
    const options = skip === null ? [] : [skip];
    return { id, text, options, multiple: false, allowText: false, image, purpose };
  }
  if (!answerable({ options, allowText })) return null;
  if (
    [
      showsColorCode,
      showsShapeValue,
      showsAmbientValue,
      showsPatternValue,
      showsPhotoFrameValue,
      showsLayoutValue,
      showsSeasonValue,
      showsLpPartValue,
      showsMotionValue,
      showsEntranceValue,
      showsLpAccentValue,
      showsTapValue,
      showsFoundLightValue,
      showsSoundValue,
      showsTapSoundValue,
      showsLookValue,
      showsPresetValue,
    ].some((shows) => shows(text, options)) ||
    mixesLooks(options, multiple) ||
    mixesAmbients(options, multiple) ||
    mixesPatterns(options, multiple) ||
    mixesPhotoFrames(options, multiple) ||
    mixesLayouts(options, multiple) ||
    mixesSeasons(options, multiple) ||
    mixesLpParts(options) ||
    mixesMotions(options, multiple) ||
    mixesEntrances(options, multiple) ||
    mixesLpAccents(options, multiple) ||
    mixesTaps(options, multiple) ||
    mixesFoundLights(options, multiple) ||
    mixesSounds(options, multiple) ||
    mixesTapSounds(options, multiple)
  ) {
    return null;
  }
  return { id, text, options, multiple, allowText, image: false };
}
