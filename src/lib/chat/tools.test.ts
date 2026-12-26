import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { seasonGuide } from '../ar/seasonSamples';
import { AMBIENT_SOUNDS, OBJECT_SHAPES, TAP_SOUNDS } from '../ar360/config';
import { presetGuide } from '../ar360/presets';
import { SCENE_IDS, sceneGuide } from '../ar360/scenes';
import {
  APPEAR_DESCRIPTION,
  APPEARS,
  FOUND_LIGHTS,
  IMAGE_TRACKING_PRESET_IDS,
  ImageTrackingConfigSchema,
  PART_MOTION_DESCRIPTION,
  PART_MOTIONS,
  PART_TYPES,
  SCRATCH_DESCRIPTION,
} from '../imageTracking/config';
import { imageTrackingPresetGuide } from '../imageTracking/presets';
import { START_MESSAGE, SYSTEM_PROMPT } from './prompt';
import {
  ASK_USER,
  BAD_QUESTION,
  ImageTrackingInput,
  parseQuestion,
  SET_AR_CONFIG,
  SET_IMAGE_TRACKING_CONFIG,
  TOOLS,
} from './tools';

describe('TOOLS', () => {
  it('質問と、360 度・画像トラッキングの設定の 3 つのツールを出す', () => {
    expect(TOOLS.map((t) => t.name)).toEqual([ASK_USER, SET_AR_CONFIG, SET_IMAGE_TRACKING_CONFIG]);
    expect(SET_IMAGE_TRACKING_CONFIG).toBe('set_image_tracking_config');
    expect(ASK_USER).toBe('ask_user');
    expect(SET_AR_CONFIG).toBe('set_ar_config');
  });

  it('ask_user は質問文・選択肢・複数選択・自由記述をすべて必須にする', () => {
    const ask = TOOLS[0];
    expect(ask?.input_schema.required).toEqual(['text', 'options', 'multiple', 'allowText']);
    expect(ask?.input_schema.additionalProperties).toBe(false);
  });

  it('set_ar_config の形は検証の範囲（形の種類・必須項目）と合っている', () => {
    const schema = TOOLS[1]?.input_schema as {
      required: string[];
      properties: { objects: { items: { properties: { shape: { enum: string[] } } } } };
    };
    expect(schema.required).toEqual([
      'title',
      'description',
      'background',
      'objects',
      'layout',
      'features',
      'lp',
      'ui',
    ]);
    expect(schema.properties.objects.items.properties.shape.enum).toEqual([...OBJECT_SHAPES]);
  });

  it('環境音は 3D の編集画面で聞いて選べると案内し、「編集画面では鳴らない」とは伝えない（editor-sound-samples.md の R9）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) =>
      l.includes('環境音（features.ambientSound）'),
    );
    expect(line).toContain('「機能」の「環境音を聞いて選ぶ」で 1 つずつ聞いて選べる');
    expect(line).not.toContain('編集画面では鳴らず');
  });

  it('画像トラッキングの進め方と部品の説明に、押すと出る説明の付け方・やめ方・書く内容の決まりを含む（part-tap-info.md の R10）', () => {
    const section = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 画像トラッキングの進め方'),
      SYSTEM_PROMPT.indexOf('## 種類を変えるとき'),
    );
    expect(section).toContain('info（{ heading, text }）');
    expect(section).toContain('ユーザーに聞くか、ユーザーの話したことだけから書く');
    expect(section).toContain('やめるときは info に null を書く');
    // info-tour.md の R7
    expect(section).toContain('「前へ」「次へ」で、parts に書いた順に読み進められる');
    expect(section).toContain('読んでほしい順に並べる');
    expect(section).toContain('並べ替えるときは、上に見せる部品の z を 0.01 大きくする');
    const tool = TOOLS.find((t) => t.name === SET_IMAGE_TRACKING_CONFIG);
    const schema = tool?.input_schema as unknown as {
      properties: { parts: { items: { properties: Record<string, unknown> } } };
    };
    expect(schema.properties.parts.items.properties.info).toMatchObject({
      type: ['object', 'null'],
      description: expect.stringContaining('「前へ」「次へ」で、parts に書いた順に読み進められる'),
      required: ['heading', 'text'],
    });
  });

  it('360 度の進め方と物の説明に、押すと出る説明の付け方・やめ方・書く内容の決まりを含む（ar360-tap-info.md の R9）', () => {
    const section = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 360 度の進め方'),
      SYSTEM_PROMPT.indexOf('## 画像トラッキングの進め方'),
    );
    expect(section).toContain('info（{ heading, text }）');
    expect(section).toContain('ユーザーに聞くか、ユーザーの話したことだけから書く');
    expect(section).toContain(
      '見つけるゲームが ON なら、物を見つけたとき（はずれは押したとき）に説明が出る',
    );
    // info-tour.md の R7
    expect(section).toContain('「前へ」「次へ」で、objects に書いた順に読み進められる');
    expect(section).toContain('読んでほしい順に objects を並べる');
    expect(section).toContain('やめるときは info に null を書く');
    const tool = TOOLS.find((t) => t.name === SET_AR_CONFIG);
    const schema = tool?.input_schema as unknown as {
      properties: { objects: { items: { properties: Record<string, unknown> } } };
    };
    expect(schema.properties.objects.items.properties.info).toMatchObject({
      type: ['object', 'null'],
      required: ['heading', 'text'],
    });
  });

  it('360 度の進め方に、周りを回る動きの意味・重なりの注意・毎回書くことを含む', () => {
    // Claude Code の経路では項目ごとの説明が届かないので、指示にも書く
    const section = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 360 度の進め方'),
      SYSTEM_PROMPT.indexOf('## 画像トラッキングの進め方'),
    );
    expect(section).toContain('orbit（体験する人の周りを正面から右へ回り続ける');
    expect(section).toContain('見つけるゲームの動く的');
    expect(section).toContain('並べ方で決まる位置から始まり、距離・高さは変わらない');
    expect(section).toContain('回る物は見つめても見つからない（押して見つける）');
    expect(section).toContain('slow は 120 秒・normal は 60 秒・fast は 30 秒で 1 周');
    expect(section).toContain('height か distance を変える');
    expect(section).toContain('止めるとき以外は毎回書く（省くと止まる）');
  });

  it('360 度の進め方に、物ごとの揺れ方の種類・自転は別なこと・毎回書くことを含む（ar360-object-motion.md の R8）', () => {
    const section = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 360 度の進め方'),
      SYSTEM_PROMPT.indexOf('## 画像トラッキングの進め方'),
    );
    for (const motion of ['（float）', '（bounce。', '（sway。', '（pulse。', '（still。']) {
      expect(section).toContain(motion);
    }
    expect(section).toContain(
      'still でも自転は止まらないので、止めて見せるときは spin も false にする',
    );
    expect(section).toContain(
      '幅・速さは選べない。付けた motion は、元の浮き沈みに戻すとき以外は毎回書く',
    );
  });

  it('360 度の進め方に、はずれの物の意味・お題・押したときだけ選ぶこと・毎回書くことを含む', () => {
    const section = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 360 度の進め方'),
      SYSTEM_PROMPT.indexOf('## 画像トラッキングの進め方'),
    );
    expect(section).toContain('decoy を true にすると「はずれ」になる');
    expect(section).toContain('何を探すか（お題）を LP の文に書く');
    expect(section).toContain('押した物だけが答えになり、見つめる・歩いて近づくでは見つからない');
    expect(section).toContain('照準は出ない');
    expect(section).toContain('探す物を 1 つ以上残す');
    expect(section).toContain('手前の物に隠れた物は押せないので、同じ方角に重ねて置かない');
    expect(section).toContain('はずれのままにする物には毎回書く（省くと探す物に戻る）');
  });

  it('360 度の進め方に、見つける順番の場面・決まり方・はずれと使えないことを含む（find-game-order.md の R11）', () => {
    const section = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 360 度の進め方'),
      SYSTEM_PROMPT.indexOf('## 画像トラッキングの進め方'),
    );
    expect(section).toContain(
      'features.findOrder を true にすると、objects に書いた順にしか見つからない',
    );
    expect(section).toContain('会社の歩み・作り方の手順・見どころ巡り・謎解き');
    expect(section).toContain('label には番号を書かない');
    expect(section).toContain(
      'はずれ（decoy）とは一緒に使えない。見つけるゲームを OFF にした・はずれを混ぜた書き出しでは順番が消えるので、戻すときは true を書く',
    );
    expect(section).toContain('ラベルの頭に「1. 」からの番号が自動で付く');
    expect(section).toContain('順番を変えるときは objects の並びを変える');
    expect(section).toContain(
      'features.hideNames を true にすると、始めはどのラベルも「？」になり、見つけると「✓ 名前」に変わる',
    );
    expect(section).toContain('始めは名前が見えないので、何を探すかは LP の文に書く');
    // find-game-hint.md の R8
    expect(section).toContain('子ども連れ・店頭・イベントなど、最後まで遊んでクリアしてほしい体験');
    expect(section).toContain(
      'features.findHint を true にすると、20 秒の間 1 つも見つからないとき',
    );
    expect(section).toContain('はずれ（decoy）があると、答えが分かってしまうので出ない');
    // ar360-pick-up.md の R10
    expect(section).toContain(
      'features.pickUp を true にすると、物を押したときに目の前に来て、指でなぞって回しながら見られる',
    );
    expect(section).toContain('商品紹介・作品や展示・記念の品');
    expect(section).toContain('見つけるゲームとは一緒に使えない');
    // ar360-ambient-sound.md の R9
    expect(section).toContain('水の中（underwater。海の中）');
    // ambient-sound-kinds.md の R5
    for (const text of [
      '雲の上・昼の草原・雪の森・雪山のゲレンデ・オーロラの雪原・砂漠・遺跡）',
      '桜並木・バラの庭園・牧場・昼の庭や草原・竹林・森）',
      '夏祭りの夜・七夕の夜・お月見の夜・秋の夜・星空の草原）',
      '川のせせらぎ（stream。紅葉の庭園・和室と庭園・竹林・鯉のぼりの川辺・滝のある渓谷・温泉の露天風呂）',
      'たき火（fire。クリスマスの部屋の暖炉・古代の遺跡のたいまつ・夕暮れのキャンプ場）',
      'セミの声（cicadas。ひまわり畑・田んぼと里山・夏の昼の屋外）',
      '風鈴（windchime。和室と庭園・夏の和の体験）から、背景の景色に合う 1 つを選ぶ',
      '暖炉のある部屋と和室のほかの室内・街・ライブ・宇宙の景色に合う自然の音は無いので、題材に合う曲があればその曲を提案し、無ければ付けない',
      // ambient-music.md の R7
      'オルゴール（musicbox。誕生日・記念日・思い出・赤ちゃんや子ども向け）・お祭りの太鼓（matsuri。夏祭り・縁日・和の催し）・冬の鈴（sleigh。クリスマス・冬のセール）',
      '曲名を言われたら、流せないことを伝えて、題材に合う曲があれば提案する',
    ]) {
      expect(section).toContain(text);
    }
    expect(section).toContain('付けるときは ui.sound も top か bottom にして');
    expect(section).toContain(
      '人のにぎわい・曲名のある曲・歌・流行の曲・店の曲・音声ファイルは流せない',
    );
    // find-game-clear-scene.md の R9
    expect(section).toContain('最後まで遊んだごほうびや結末を見せたい体験に向く');
    expect(section).toContain(
      'features.clearScene に景色の id を書くと、全部見つけたときに背景がその景色に変わる',
    );
    expect(section).toContain('花火（fireworks）と一緒なら、花火の見える夜や暗い景色を選ぶ');
    // scene-tour.md の R10
    expect(section).toContain(
      '景色めぐり（features.sceneTour）: 体験する人が画面の下の「‹」「›」を',
    );
    expect(section).toContain('（features.clearScene）とは一緒に使えない');
  });

  it('360 度・画像トラッキングの進め方に、魚と鳥の向きと自転の注意を含む', () => {
    // Claude Code の経路では項目ごとの説明が届かないので、指示にも書く
    const [ar360 = '', imageTracking = ''] = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 360 度の進め方'),
    ).split('## 画像トラッキングの進め方');
    expect(ar360).toContain('形に fish（魚）と bird（鳥）がある');
    expect(ar360).toContain('頭は右（orbit の進む向き）を向く');
    expect(ar360).toContain('左向きにするには rotation の y を 180 にする');
    expect(ar360).toContain('z を 180 にすると逆さになる');
    expect(ar360).toContain(
      '泳ぐ・飛ぶように見せるときは spin を false にする（省くと自転し、その場で回ってしまう）',
    );
    expect(imageTracking).toContain(
      '3D の形の fish（魚）・bird（鳥）は右を向く（変えられない）。orbit で回すと、頭を進む向き（反時計回り）に向けて泳ぐ・飛ぶ（spin を false にする。true だとその場で自転する）。画像の面にいつも立ち（tilt でも変わらない）、壁のポスターのように正面から見る画像では上の縁しか見えず魚・鳥と分からないので、机に置くなど斜め上から見る画像でだけ使う',
    );
  });

  it('360 度の進め方に、並べ方「らせん」の値・昇り方・向く場面を含む', () => {
    // Claude Code の経路では項目ごとの説明が届かないので、指示にも書く
    const section = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 360 度の進め方'),
      SYSTEM_PROMPT.indexOf('## 画像トラッキングの進め方'),
    );
    const line = section.split('\n').find((l) => l.includes('オブジェクトの並べ方（周りを一周'));
    expect(line).toContain('ばらばら・らせん・1 つずつ場所を決める');
    expect(line).toContain('らせん（layout.type の spiral。distance だけを書く）');
    expect(line).toContain('書いた順に、正面の低い所から右へ一周しながら高い所へ昇る');
    expect(line).toContain('年表・成長の記録・手順・物語など順番のある内容');
    expect(line).toContain('昇らせる物には height を書かない');
  });

  it('360 度の体験は景色から始まり、カメラは背景の切り替えで使うと伝える（scene-background.md の R7）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.startsWith('- 360 度の体験は'));
    expect(line).toContain('360 度の景色から始まり、カメラは使わない');
    expect(line).toContain('「カメラ」を押したときにカメラの許可を求め');
    expect(line).toContain('もう一度「カメラ」を押せば試せる');
    expect(SYSTEM_PROMPT).not.toContain('カメラをもう一度試す');
  });

  it('景色の一覧を渡し、答えに合う景色を選ばせ、ぴったりが無いときの伝え方を決める（scene-background.md の R2・R3）', () => {
    expect(SYSTEM_PROMPT).toContain(sceneGuide());
    expect(SYSTEM_PROMPT).toContain('合う景色を上の一覧から自分で選ぶ');
    expect(SYSTEM_PROMPT).toContain('id はユーザーに見せず、名前（桜並木など）で話す');
    expect(SYSTEM_PROMPT).toContain(
      '近い景色にしたことと自分の 360 度画像も使えることを必ず伝える',
    );
  });

  it('景色を選び直すときは、景色の id を値にした選択肢で候補を出させる（scene-choice-samples.md の R4）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('景色の見本の画像が付く'));
    expect(line).toContain('合う景色を 2〜4 個');
    expect(line).toContain('value を景色の id にする');
    expect(line).toContain('いまの景色を除いて');
    expect(line).toContain('questions は使わない');
    expect(line).toContain('景色を選ぶ質問以外では、選択肢の value に景色の id を使わない');
    expect(line).toContain('label は景色の名前から始め');
    expect(line).toContain('合う景色が 1 つに決まるときは、聞かずに書き出す');
    // 最初の景色は、いままでどおり選ばせない（決定 3）
    expect(SYSTEM_PROMPT).toContain('景色の一覧を並べて選ばせず');
  });

  it('LP の雰囲気を選び直すときは、look- を付けた値の選択肢で候補を出させる（look-choice-samples.md の R5）', () => {
    for (const part of [
      '- look-newYear（お正月）: {"background":{"type":"gradient","from":"#8E0F19","to":"#660A12"},"textColor":"#FFFAEE","buttonColor":"#F2C14E","buttonTextColor":"#3A0A0A","font":"mincho","buttonRadius":"rounded"}',
      '「お正月」「バレンタイン」「さくら」「あじさい」「夏祭り」「ひまわり」「紅葉」「ハロウィン」「クリスマス」「雪」は季節・行事のセットで、体験の時期や題材に合うときだけ使います。',
      '- look-japanese（和）: {"background":{"type":"solid","color":"#F7F2E7"},"textColor":"#2A2A2A","buttonColor":"#B3312D","buttonTextColor":"#FFFFFF","font":"mincho","buttonRadius":"square"}',
    ]) {
      expect(SYSTEM_PROMPT).toContain(part);
    }
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('LP の小さな見本'));
    expect(line).toContain('360 度・画像トラッキングのどちらでも');
    expect(line).toContain('2〜4 個、いまの LP と 6 つの項目が全部同じセットを除いて');
    expect(line).toContain('questions は使わず、multiple は false・allowText は true');
    expect(line).toContain(
      '背景が画像・ぼかし・ゆっくり回す景色なら、選ぶとセットの色の背景に替わることを質問の文で伝える',
    );
    expect(line).toContain('セットに無い色を望んでいるときは、その次の配色の選択肢を使う');
    expect(line).toContain('見た目を選ぶ質問以外では、value を look- で始めない');
  });

  it('季節・行事に合わせるときは、season-・partseason- を付けた値の選択肢で候補を出させる（season-choice-samples.md の R5〜R7）', () => {
    expect(SYSTEM_PROMPT).toContain(seasonGuide());
    const lines = SYSTEM_PROMPT.split('\n');
    const line = lines.find((l) => l.includes('景色の絵と物の色の帯'));
    for (const part of [
      '360 度・画像トラッキングのどちらでも',
      'questions は使わず、multiple は false・allowText は true',
      '360 度の AR なら season- に、画像トラッキングの AR なら partseason- に',
      '当てはまるときにサーバーが質問の文の最後に足すので書かない',
      'きらめきが明るい画像の上ではほとんど見えないことも伝える',
      'かざす画像が暗い色だとユーザーが話したときだけ候補に入れる',
      '環境音がまだ無ければ付けずに、季節の音も付けられることを伝える',
      '背景がアップロードした画像なら、聞かずに書き出さず、景色が替わることを伝えて選んでもらう',
      '開始画面も同じ季節の「LP の見た目のセット」に合わせられることを一言伝える',
      '季節・行事のセットを選ぶ質問以外では、value を season-・partseason- で始めない',
    ]) {
      expect(line).toContain(part);
    }
    const how = lines.find((l) => l.startsWith('当て方: '));
    expect(how).toContain('足りなければ 1 色目に戻る');
    expect(how).toContain(
      '（features.clearScene）にもあれば、そちらから外して、外したことを伝える',
    );
    expect(how).toContain('ui.photoFrame は撮影ボタン（ui.photo）があるときだけ書く');
    expect(how).toContain('音のボタンが無ければ、ui.sound も一緒に付ける');
    expect(how).toContain('LP の背景も新しい景色に替わる');
    expect(how).toContain('文字が読めるかをプレビューで確かめてほしいことを伝える');
    expect(how).toContain('花火、LP など）は変えない');
    // LP の雰囲気を選ぶ決まりと、どちらを使うかがぶつからない
    expect(lines.find((l) => l.includes('LP の小さな見本'))).toContain(
      '体験も含めて季節や行事に合わせたいと言われたときは、次の季節・行事の選択肢を使う',
    );
  });

  it('色を選び直すときは、見本の色を付けた選択肢で候補を出させる（color-choice-samples.md の R5）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('色の見本が付き'));
    expect(line).toContain('配色を 2〜4 個');
    expect(line).toContain('options の colors');
    expect(line).toContain('questions は使わず、multiple は false・allowText は true');
    expect(line).toContain('360 度・画像トラッキングのどちらでも');
    expect(line).toContain('合う色が 1 つに決まるときは、聞かずに書き出す');
    expect(line).toContain('色コードは書かない');
    expect(line).toContain(
      '結果にある直し方（文字の色。それで足りなければ背景やボタンの色）で直し、直したことを伝える（見本に、ユーザーが会話で話した色・編集画面で選んだ色を入れていたら、その色だけは指定した色のまま変えない）',
    );
  });

  it('形を選び直すときは、shape- を付けた値の選択肢で候補を出させる（shape-choice-samples.md の R5）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('形の見本の画像が付き'));
    expect(line).toContain('360 度・画像トラッキングのどちらでも');
    expect(line).toContain('体験に合う形を 2〜6 個、変えたい物のいまの形を除いて');
    expect(line).toContain('questions は使わず、allowText は true');
    expect(line).toContain('value を shape- に shape の値をつなげたもの');
    expect(line).toContain(
      '（ハート・星・三日月・宝石・コイン・花・矢印・魚・鳥）とドーナツ・結び目も',
    );
    expect(line).toContain('立方体・球・多面体・プレゼント箱・宝箱から選ぶ');
    expect(line).toContain(
      '形を選ぶ質問（最初のカードの「オブジェクト」を含む）以外では、value を shape- で始めない',
    );
    expect(line).toContain('合う形が 1 つに決まるときは、聞かずに書き出す');
  });

  it('周囲の演出を選ぶときは、particle- を付けた値の選択肢で候補を出させる（ambient-choice-samples.md の R5）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('演出の見本の画像が付き'));
    expect(line).toContain('360 度・画像トラッキングのどちらでも');
    expect(line).toContain('体験に合うものを 2〜4 個、いまの演出を除いて');
    expect(line).toContain('questions は使わず、multiple は false・allowText は true');
    expect(line).toContain('value を particle- に type の値をつなげたもの');
    expect(line).toContain('particle- の値は書かない');
    expect(line).toContain('演出を選ぶ質問以外では、value を particle- で始めない');
    expect(line).toContain('環境音・押したときの演出・タップの演出・花火を選ぶ質問');
    expect(line).toContain(
      '候補に入れるのは、いまの背景が夜や暗い景色のときか、アップロードした画像（360 度画像・かざす画像）が暗い色だとユーザーが話したときだけ',
    );
    expect(line).toContain('量はいまの量（演出がまだ無ければ normal）');
    expect(line).toContain('合うものが 1 つに決まるときは、聞かずに書き出す');
  });

  it('LP の背景の模様を選ぶときは、pattern- を付けた値の選択肢で候補を出させる（pattern-choice-samples.md の R5）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('模様の見本の画像が付き'));
    expect(line).toContain('360 度・画像トラッキングのどちらでも');
    expect(line).toContain('体験に合うものを 2〜4 個、いまの模様を除いて');
    expect(line).toContain('questions は使わず、multiple は false・allowText は true');
    expect(line).toContain('value を pattern- に lp.pattern の値をつなげたもの');
    expect(line).toContain('pattern- の値は書かない');
    expect(line).toContain('colors は付けない');
    expect(line).toContain('ボタンの色で、見本よりうすく敷かれることを質問の文で伝える');
    expect(line).toContain('模様を選ぶ質問以外では、value を pattern- で始めない');
    expect(line).toContain(
      'ただし、いまの LP の背景が画像・ぼかし・ゆっくり回す景色なら模様は出ないので、背景を替えることを頼まれても同意されてもいなければ、書き出す前にも選択肢を出す前にも、単色かグラデーションの背景に替えてよいかを聞く。同意の無いまま残りを任されたら、背景も模様も変えない',
    );
    expect(line).toContain('合うものが 1 つに決まるときは、聞かずに書き出す');
  });

  it('写真の枠を選ぶときは、frame- を付けた値の選択肢で候補を出させる（photo-frame-choice-samples.md の R5）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('枠の見本の画像が付き'));
    expect(line).toContain('360 度の AR で');
    expect(line).toContain('体験に合うものを 2〜4 個、いまの枠を除いて');
    expect(line).toContain('questions は使わず、multiple は false・allowText は true');
    expect(line).toContain('value を frame- に ui.photoFrame の値をつなげたもの');
    expect(line).toContain('frame- の値は書かない');
    expect(line).toContain('colors は付けない');
    expect(line).toContain('枠は、書き出したページで撮った写真に付くことを質問の文で伝える');
    expect(line).toContain(
      '撮影ボタンがまだ無ければ、撮影ボタンも付けることを同じ質問の文で伝え、選ばれたら ui.photo も一緒に書き出す',
    );
    expect(line).toContain('枠を選ぶ質問以外では、value を frame- で始めない');
    expect(line).toContain('合うものが 1 つに決まるときは、聞かずに書き出す');
    expect(line).toContain(
      '画像トラッキングには撮影ボタンが無いので、枠の質問は出さず、付けられないことを伝える',
    );
    expect(line).toContain(
      '星空のふち・紅葉のふち・ハロウィンのふち・青海波のふち・風船のふち）から始め',
    );
  });

  it('登場のしかたを選ぶときは、entrance- か appear- を付けた値の選択肢で候補を出させる（entrance-choice-samples.md の R7）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('登場をくり返す見本が付き'));
    for (const text of [
      '体験に合うものを 2〜4 個、いまのものを除いて',
      'questions は使わず、multiple は false・allowText は true',
      'entrance- に features.entrance の値をつなげたもの',
      'appear- に appear の値をつなげたもの',
      'entrance- や appear- の値は書かない',
      '全部の物が同じ動きになることも伝える',
      'どの部品に付けるかを質問の文で伝え',
      'stand は、相手の全部が shape か、tilt が 30 以上の部品（fitImage が true の動画を除く）のときだけ',
      'いまの登場の仕方は、相手の全部がいまそれのときだけ除く',
      'いちばん見てほしい部品を 1〜3 個',
      '画面に出る部品（ナレーションを除く）が無ければ',
      '球のように回っても見た目の変わらない形だけのときは spin を候補に入れない',
      '登場のしかたを言われた・合うものが 1 つに決まるときは、聞かずに書き出す',
    ]) {
      expect(line).toContain(text);
    }
  });

  it('揺れ方を選ぶときは、motion- を付けた値の選択肢で候補を出させる（motion-choice-samples.md の R6）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('その場で動く見本が付き'));
    for (const text of [
      '360 度・画像トラッキングのどちらでも',
      '体験に合うものを 2〜4 個、相手の物のいまの揺れ方を除いて',
      'questions は使わず、multiple は false・allowText は true',
      'value を motion- に motion の値をつなげたもの',
      'motion- の値は書かない',
      'colors は付けない',
      'どの物に付けるかを質問の文で伝える',
      'いちばん見てほしい物を 1〜3 個選んで',
      '登場するとき・出てくるときの動きの話なら、次の登場のしかたの決まりに従う',
      '揺れ方を選ぶ質問以外では、value を motion- で始めない',
      '揺れ方を言われた・合うものが 1 つに決まるときは、聞かずに書き出す',
      '動きを付けられる部品（3D の形・画像・文字・リンクのボタン）が無ければ',
    ]) {
      expect(line).toContain(text);
    }
  });

  it('並べ方を選ぶときは、layout- を付けた値の選択肢で候補を出させる（layout-choice-samples.md の R5）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('並べ方の見本の画像が付き'));
    for (const text of [
      '360 度の AR で',
      '体験に合うものを 2〜4 個、いまの並べ方を除いて',
      'questions は使わず、multiple は false・allowText は true',
      'value を layout- に layout.type の値をつなげたもの',
      'layout- の値は書かない',
      'colors は付けない',
      '絵の青い人が体験する人で、うすい青の向きが最初に見える正面だと、質問の文で伝える',
      'いまの並べ方が manual なら、置いた場所が変わることは画面が質問の文に自動で足すので、自分では書かない',
      '並べ方を選ぶ質問以外では、value を layout- で始めない',
      '並べ方を言われた・合うものが 1 つに決まるときは、見本を出さない',
      '物が 1 つだけなら並びの違いは出ないので',
      '画像トラッキングには並べ方の型が無いので',
    ]) {
      expect(line).toContain(text);
    }
  });

  it('環境音を選ぶときは、sound- を付けた値の選択肢で、聞いて選べるように候補を出させる（sound-choice-samples.md の R6）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('「聞く」ボタンが付き'));
    for (const text of [
      '360 度・画像トラッキングのどちらでも、ask_user で',
      '背景の景色（画像トラッキングではかざす画像の絵）と体験に合うものを 2〜4 個、いまの音を除いて',
      'questions は使わず、multiple は false・allowText は true',
      'value を sound- に features.ambientSound の値をつなげたもの',
      'sound- の値は書かない',
      'colors は付けない',
      '音のボタンも付けることを同じ質問の文で伝え、選ばれたら ui.sound も一緒に書き出す',
      '「はい」をもらったのと同じに扱い、もう一度聞かない',
      '合う音・曲が 1 つしか無いときは、その 1 つと「付けない」を出す',
      '環境音を選ぶ質問以外では、value を sound- で始めない',
      '音を言われたら、聞かずに書き出す',
      '景色・絵に合う音も、題材に合う曲も無ければ、選択肢を出さずにそのことを伝える',
    ]) {
      expect(line).toContain(text);
    }
  });

  it('LP に足す部品を選ぶときは、lpblock- を付けた値の選択肢で、見本つきで候補を出させる（lp-part-choice-samples.md の R5）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('value を lpblock- に'));
    for (const text of [
      '360 度・画像トラッキングのどちらでも',
      '体験に合うものを 2〜6 個',
      'questions は使わず、allowText は true',
      'いくつか足してよければ multiple は true',
      'いまの LP にまだ無い部品',
      'value を lpblock- に lp.blocks[].type の値をつなげたもの',
      'lpblock- の値は書かない',
      'colors は付けない',
      '見本の文・写真・色は例で',
      '書き出す（中身を作らない）',
      'LP の部品は開始ボタンを含めて 12 個まで',
      'もう 12 個あれば、選択肢を出す前にどれを外すかを聞く',
      'あといくつ足せるかを質問の文で伝える',
      '空きより多く選ばれたら、書き出す前に、どれを見送るか・外すかを聞く',
      'LP の部品を選ぶ質問以外では、value を lpblock- で始めない',
      '見送る部品・外す部品を聞く質問でも使わない',
      '見本を出さずに進める',
    ]) {
      expect(line).toContain(text);
    }
  });

  it('LP の見出しの飾り・開始ボタンの動きを選ぶときは、lphead-・lpgo- を付けた値の選択肢で、見本つきで候補を出させる（lp-accent-choice-samples.md の R7）', () => {
    const lines = SYSTEM_PROMPT.split('\n').filter((l) => l.includes('value を lphead- に'));
    expect(lines).toHaveLength(1);
    for (const text of [
      '360 度・画像トラッキングのどちらでも',
      'questions は使わず、multiple は false・allowText は true',
      'いま付いているものを除いて',
      'value を lphead- に lp.headingMark の値をつなげたもの',
      'lpgo- に lp.buttonMotion の値をつなげたもの',
      'lphead-・lpgo- の値は書かない',
      'colors は付けない',
      '見本の文字と色は例で',
      '飾りと輪の色は LP の開始ボタンの色から決まる',
      '1 つの質問に混ぜず',
      '9 文字を超える見出しがあれば、rays を候補に入れない',
      '見出しが 1 つも無ければ、飾りの選択肢は出さず',
      '選ぶ質問以外では、value を lphead-・lpgo- で始めない',
      '見本を出さずに書き出す',
    ]) {
      expect(lines[0]).toContain(text);
    }
  });

  it('見つけたときの光を選ぶときは、foundlight- を付けた値の選択肢で、見本つきで候補を出させる（found-light-choice-samples.md の R7）', () => {
    const lines = SYSTEM_PROMPT.split('\n').filter((l) => l.includes('foundlight- に'));
    expect(lines).toHaveLength(1);
    for (const text of [
      '画像トラッキングで、',
      'いまの光を除いて 2〜3 個',
      'multiple は false・allowText は true',
      'foundlight- に features.foundLight の値をつなげたもの',
      'foundlight-none',
      'foundlight- の値は書かない',
      '本物の光は開始ボタンの色から決まる',
      '光を選ぶ質問以外では、value を foundlight- で始めない',
      '光を言われた・任されたときは、見本を出さずに書き出す',
      '360 度の AR には付かない',
    ]) {
      expect(lines[0]).toContain(text);
    }
  });

  it('物を押したときの演出を選ぶときは、tapburst- か tapfall- を付けた値の選択肢で、見本つきで候補を出させる（tap-choice-samples.md の R7）', () => {
    const lines = SYSTEM_PROMPT.split('\n').filter((l) => l.includes('tapburst- に'));
    expect(lines).toHaveLength(1);
    for (const text of [
      '360 度・画像トラッキングのどちらでも',
      '体験に合うものを 2〜4 個、いまの演出を除いて',
      'questions は使わず、multiple は false・allowText は true',
      '360 度では tapburst- に features.tap の値をつなげたもの',
      '画像トラッキングでは tapfall- に features.tap.type の値をつなげたもの',
      'tapburst- や tapfall- の値は書かない',
      'colors は付けない',
      '見本の色は例だと質問の文で伝え',
      '360 度では、粒の色が置いた物の色から決まること（桜の花びらだけはいつも桜色）も伝える',
      '桜の花びら（petals）と音符（notes）は 360 度だけ',
      'かざす画像が白っぽいと分かっていれば、sparkle を候補に入れない',
      '選ぶ質問以外では、value を tapburst- や tapfall- で始めない',
      '演出を言われた・任されたときは、見本を出さずに書き出す',
    ]) {
      expect(lines[0]).toContain(text);
    }
  });

  it('押したときの音を選ぶときは、tapsound- を付けた値の選択肢で、聞いて選べるように候補を出させる（tap-sound-choice-samples.md の R5）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('value を tapsound- に'));
    for (const text of [
      '360 度・画像トラッキングのどちらでも',
      '体験に合うものを 2〜4 個、いまの音を除いて',
      'questions は使わず、multiple は false・allowText は true',
      'value を tapsound- に features.tapSound の値をつなげたもの',
      'tapsound- の値は書かない',
      'colors は付けない',
      '「聞く」で鳴るのは 1 つ目の高さで、本物では高さが、360 度は置いた順に、画像トラッキングは押すたびに変わる（太鼓はどれも同じ）ことを質問の文で伝える',
      '押したときの音を選ぶ質問以外では、value を tapsound- で始めない',
      '音を言われたら、聞かずに書き出す',
    ]) {
      expect(line).toContain(text);
    }
  });

  it('色で描く背景を、指示にもツールの定義にも残さない（scene-background.md の R4）', () => {
    const all = SYSTEM_PROMPT + JSON.stringify(TOOLS);
    for (const word of [
      'procedural',
      'skyline',
      'background.clouds',
      'background.water',
      'celestial',
      '自動生成',
    ]) {
      expect(all).not.toContain(word);
    }
  });

  it('体験中に画面を点けたままにすることが、どちらの AR にもいつも付くと伝える', () => {
    const section = SYSTEM_PROMPT.slice(SYSTEM_PROMPT.indexOf('## 決まりごと'));
    expect(section).toContain(
      'AR の体験中は、スマホの画面が自動で暗くなったりロックされたりしない（360 度・画像トラッキングのどちらも。設定に書かなくてもいつも付き、消せない）',
    );
    // 前に書き出したページには付いていないので、書き出し直さずに「付いている」と答えない
    expect(section).toContain('同じ設定で書き出し直してから、付いていることを伝える');
    expect(section).toContain('まだ一度も書き出していなければ、作るページにいつも付くと伝える');
    expect(section).toContain('古いブラウザや、電池の残りが少ないときは効かない');
  });

  it('見つけた数の地は、前に書き出したページには付いていないので、書き出し直してから伝える', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('暗い半透明の地が付く'));
    expect(line).toContain('同じ設定で書き出し直してから伝える');
    expect(line).toContain('見つけた数が読みにくい・背景に埋もれると相談されたら');
    expect(line).toContain('360 度だけ');
    expect(line).toContain('消せない');
  });

  it('体験中のボタンとカードの色・形は LP に合い、そこだけは変えられないと伝える（ar-page-look.md の R4）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.startsWith('- 体験中のボタン・説明や'));
    expect(line).toContain('設定では変えられない');
    expect(line).toContain('buttonColor・buttonTextColor・buttonRadius・font');
    expect(line).toContain('LP のボタンの色と一緒に変わることを伝えてから');
  });

  it('見つけた物の一覧は、見つけた数を出したページにだけ付き、前のページは書き出し直してから伝える', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('まだの物の一覧が開く'));
    expect(line).toContain('見つけた数（ui.counter）を出していれば');
    expect(line).toContain('同じ設定で書き出し直してから伝える');
    expect(line).toContain('360 度だけ');
    expect(line).toContain('消せない');
  });

  it('開始ボタンがいつも画面の中に残ることと、前のページには付かないことを伝える（lp-start-button-in-view.md の R8）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('どこまでスクロールしても'));
    expect(line).toContain('360 度・画像トラッキングのどちらも');
    expect(line).toContain('設定に書かなくてもいつも働き、消せない');
    expect(line).toContain('画面の下か上の端に残り');
    expect(line).toContain('画面に収まる短い開始画面では何も変わらない');
    expect(line).toContain('高さが 320px より低い枠に埋め込んだときは残らない');
    expect(line).toContain('開始画面が長くて始めにくいと相談されたら');
    expect(line).toContain('同じ設定で書き出し直してから伝える');
  });

  it('PC で開いた人に出す QR コードが、どちらの AR にもいつも付くと伝える（lp-open-on-phone.md の R9）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('スマホで開くための QR コード'));
    expect(line).toContain('360 度・画像トラッキングのどちらも');
    expect(line).toContain('設定に書かなくてもいつも付き、消せない');
    expect(line).toContain('https:// で公開したページだけ。チャット画面のプレビューには出ない');
    // 前に書き出したページには付いていないので、書き出し直さずに「付いている」と答えない
    expect(line).toContain('同じ設定で書き出し直してから、付いていることを伝える');
    expect(line).toContain('まだ一度も書き出していなければ、作るページにいつも付くと伝える');
    // かざす物が無い人への案内は、いつも付く QR コードではなく設定で足す（lp-target-on-pc.md の R7）
    expect(line).toContain('かざす画像が手元に無い人にも試してほしいと言われたら、target.showOnPc');
  });

  it('360 度・画像トラッキングの進め方に、風船の使いどころと見え方の注意を含む（balloon-shape.md の R6）', () => {
    const [ar360 = '', imageTracking = ''] = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 360 度の進め方'),
    ).split('## 画像トラッキングの進め方');
    expect(ar360).toContain('形に balloon（風船。ひもが下に付く）がある');
    expect(ar360).toContain('開店・周年・誕生日・セールなどのお祝い');
    expect(ar360).toContain('何個か、色と高さを変えて浮かべると華やかになる');
    expect(ar360).toContain(
      '新しく置く風船には rotation を書かない（x・z を変えると傾く）。すでに rotation のある風船は、向きを直すとき以外は同じ値を書き続ける（省くと、編集画面で付けた傾きが消える）',
    );
    expect(imageTracking).toContain(
      '3D の形の balloon（風船）は画像の面にいつも立つ（tilt でも変わらない）。壁のポスターのように正面から見る画像では丸にしか見えないので、机に置くなど斜め上から見る画像でだけ使う',
    );
  });

  it('360 度・画像トラッキングの進め方に、プレゼント箱の使いどころと見え方の注意を含む（gift-shape.md の R6）', () => {
    const [ar360 = '', imageTracking = ''] = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 360 度の進め方'),
    ).split('## 画像トラッキングの進め方');
    expect(ar360).toContain('形に gift（リボンの付いたプレゼント箱）がある');
    expect(ar360).toContain('景品やお礼のある見つけるゲームの的');
    expect(ar360).toContain('クリスマス・誕生日・バレンタインなど贈り物の体験');
    expect(ar360).toContain('リボンの色は箱の色（color）に合わせて白か赤に自動で決まり、選べない');
    expect(ar360).toContain(
      '新しく置くプレゼント箱には rotation を書かない（x・z を変えると傾く）。すでに rotation のあるプレゼント箱は、向きを直すとき以外は同じ値を書き続ける',
    );
    expect(imageTracking).toContain(
      '3D の形の gift（プレゼント箱）は、底を画像の面に着けていつも立つ（tilt でも変わらない）。壁のポスターのように正面から見る画像でも、十字のリボンとちょう結びが見えるので使える',
    );
  });

  it('360 度・画像トラッキングの進め方に、クリスマスツリーの使いどころと見え方の注意を含む（christmas-tree-shape.md の R6）', () => {
    const [ar360 = '', imageTracking = ''] = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 360 度の進め方'),
    ).split('## 画像トラッキングの進め方');
    expect(ar360).toContain('形に christmasTree（星と飾り玉の付いたクリスマスツリー）がある');
    expect(ar360).toContain('クリスマス・冬のイベント');
    expect(ar360).toContain('color を緑（#1E8E3E）にすると定番の見た目になる');
    expect(ar360).toContain('枝葉の色（color）に合わせて金か赤に自動で決まり、選べない');
    expect(ar360).toContain('飾りの無い木（森・桜など）の代わりには使わない');
    expect(ar360).toContain(
      '新しく置くツリーには rotation を書かない（x・z を変えると傾く）。すでに rotation のあるツリーは、向きを直すとき以外は同じ値を書き続ける',
    );
    expect(imageTracking).toContain(
      '3D の形の christmasTree（クリスマスツリー）は、鉢の底を画像の面に着けていつも立つ（tilt でも変わらない）。壁のポスターのように正面から見る画像では真上から見た丸い形になるので、机に置くなど斜め上から見る画像でだけ使う',
    );
    expect(imageTracking).toContain(
      '緑（#1E8E3E）が定番で、星・飾り玉・鉢の色は枝葉の色に合わせて金か赤に自動で決まり、選べない',
    );
  });

  it('360 度・画像トラッキングの進め方に、ケーキの使いどころと見え方の注意を含む（cake-shape.md の R6）', () => {
    const [ar360 = '', imageTracking = ''] = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 360 度の進め方'),
    ).split('## 画像トラッキングの進め方');
    expect(ar360).toContain('形に cake（ろうそくといちごの付いた 2 段のケーキ）がある');
    expect(ar360).toContain('誕生日・周年・開店記念・結婚などお祝いの体験');
    expect(ar360).toContain('ピンク（#F29CB7）やチョコレート色（#7A4526）が合う');
    expect(ar360).toContain(
      'クリームは生地の色に合わせて白かチョコレート色に自動で決まり、いちごは赤・ろうそくの火は金で、どれも選べない',
    );
    expect(ar360).toContain('ろうそくは 5 本で、本数・段の数は変えられず');
    expect(ar360).toContain('火は揺れたり吹き消したりできない');
    expect(ar360).toContain('ケーキに文字は書けないので、名前や年数はラベルに入れる');
    expect(ar360).toContain(
      '新しく置くケーキには rotation を書かない（x・z を変えると傾く）。すでに rotation のあるケーキは、向きを直すとき以外は同じ値を書き続ける',
    );
    expect(imageTracking).toContain(
      '3D の形の cake（ケーキ）は、底を画像の面に着けていつも立つ（tilt でも変わらない）',
    );
    expect(imageTracking).toContain('正面から見る画像では、上から見た丸いケーキ');
    expect(imageTracking).toContain('ろうそくの本数（5 本）も選べない');
    expect(imageTracking).toContain(
      '誕生日・周年・開店記念・結婚などお祝いの体験に向き、color はピンク（#F29CB7）やチョコレート色（#7A4526）が合う',
    );
    expect(imageTracking).toContain('火は揺れたり吹き消したりできない');
    expect(imageTracking).toContain('ケーキに文字は書けないので、名前や年数は文字の部品で添える');
  });

  it('360 度・画像トラッキングの進め方に、優勝カップの使いどころと見え方の注意を含む（trophy-shape.md の R6）', () => {
    const [ar360 = '', imageTracking = ''] = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 360 度の進め方'),
    ).split('## 画像トラッキングの進め方');
    expect(ar360).toContain('形に trophy（取っ手と台座の付いた優勝カップ）がある');
    for (const guide of [ar360, imageTracking]) {
      expect(guide).toContain('表彰・スポーツ大会・コンテスト');
      expect(guide).toContain('金（#E0A526）・銀（#C4C9D1）・銅（#B0703A）');
      expect(guide).toContain(
        '台座と星の色はカップの色に合わせてこげ茶かクリーム色に自動で決まり、選べない',
      );
    }
    expect(ar360).toContain('銘板に文字は書けないので、名前や順位はラベルに入れる');
    expect(ar360).toContain('見つけるゲームの最後のごほうび');
    expect(ar360).toContain(
      '新しく置く優勝カップには rotation を書かない（x・z を変えると傾く）。すでに rotation のある優勝カップは、向きを直すとき以外は同じ値を書き続ける',
    );
    expect(imageTracking).toContain('銘板に文字は書けないので、名前や順位は文字の部品で添える');
    expect(imageTracking).toContain(
      '3D の形の trophy（優勝カップ）は、底を画像の面に着けていつも立ち（tilt でも変わらない）、星のある面は画像の下の辺の側を向く',
    );
    expect(imageTracking).toContain('正面から見る画像ではカップの口しか見えない');
  });

  it('360 度・画像トラッキングの進め方に、車の使いどころと見え方の注意を含む（car-shape.md の R6）', () => {
    const [ar360 = '', imageTracking = ''] = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 360 度の進め方'),
    ).split('## 画像トラッキングの進め方');
    expect(ar360).toContain('形に car（乗用車）がある');
    for (const guide of [ar360, imageTracking]) {
      expect(guide).toContain(
        '自動車の販売店・試乗会・レンタカー・教習所・交通安全・駐車場や道の駅の案内',
      );
      expect(guide).toContain(
        'color は車体の色で、赤（#D7263D）・白（#FFFFFF）・紺（#1F3A6B）・黄（#FFC83D）が合',
      );
      expect(guide).toContain('窓の色は車体の色に合わせて自動で決まり、選べない');
      expect(guide).toContain('タイヤは回らない');
      expect(guide).toContain('実際の車種には似せられない');
      expect(guide).toContain('新しく置く車は spin を false に');
    }
    expect(ar360).toContain('orbit を付けると、体験する人の周りを車が走って見える');
    expect(ar360).toContain('揺れ方は揺れない（still）');
    expect(ar360).toContain('height を -0.8 くらいにして目の高さより低い所を走らせ');
    expect(ar360).toContain('左向きにするときだけ y を 180 にする');
    expect(imageTracking).toContain('左向きにはできない');
    expect(ar360).toContain('左向きの車に orbit を付けると後ろ向きに走る');
    expect(ar360).toContain('新しく置く車には rotation を書かない（x・z を変えると傾く）');
    expect(imageTracking).toContain(
      'タイヤを画像の面に着けていつも立ち（tilt でも変わらない）、横の面が画像の下の辺の側を、前が右を向く',
    );
    expect(imageTracking).toContain(
      'orbit で回すと、前を進む向き（反時計回り）に向けて画像の周りを走る',
    );
    expect(imageTracking).toContain('正面から見る画像では屋根しか見えないので勧めない');
  });

  it('360 度・画像トラッキングの進め方に、家の使いどころと見え方の注意を含む（house-shape.md の R6）', () => {
    const [ar360 = '', imageTracking = ''] = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 360 度の進め方'),
    ).split('## 画像トラッキングの進め方');
    expect(ar360).toContain('形に house（三角屋根と煙突の付いた家）がある');
    for (const guide of [ar360, imageTracking]) {
      expect(guide).toContain('住宅の展示場・工務店・不動産・リフォーム・引っ越し・保険の案内');
      expect(guide).toContain(
        'color は屋根と扉の色で、赤（#C0392B）・紺（#1F3A6B）・緑（#2F7D4F）が合',
      );
      expect(guide).toContain(
        '壁の色は屋根の色に合わせてクリーム色か茶色に自動で決まり、窓の色も選べない。扉は開かない',
      );
      expect(guide).toContain('実際の建物の形や間取りには変えられない');
      expect(guide).toContain('新しく置く家は spin を false に');
    }
    expect(ar360).toContain('地域や暮らしの紹介');
    expect(ar360).toContain('揺れ方は揺れない（still）にすると、建っているように見える');
    expect(imageTracking).toContain('地域の地図');
    expect(ar360).toContain('新しく置く家には rotation を書かない（x・z を変えると傾く）');
    expect(imageTracking).toContain(
      '底を画像の面に着けていつも立ち（tilt でも変わらない）、扉のある面は画像の下の辺の側を向く',
    );
    expect(imageTracking).toContain('正面から見る画像では屋根しか見えないので勧めない');
  });

  it('360 度・画像トラッキングの進め方に、雪だるまの使いどころと見え方の注意を含む（snowman-shape.md の R6）', () => {
    const [ar360 = '', imageTracking = ''] = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 360 度の進め方'),
    ).split('## 画像トラッキングの進め方');
    expect(ar360).toContain('形に snowman（帽子とマフラーの付いた雪だるま）がある');
    expect(ar360).toContain('クリスマスを過ぎた 1〜2 月にも使える');
    for (const guide of [ar360, imageTracking]) {
      expect(guide).toContain('color は帽子とマフラーの色で、雪はいつも白い');
      expect(guide).toContain('赤（#D7263D）・紺（#1F3A6B）・緑（#17723A）が合う');
      expect(guide).toContain('新しく置く雪だるまは spin を false にする');
      expect(guide).toContain(
        '帽子の帯とマフラーのしまの色は白か紺に自動で決まり、顔・腕の色も選べない',
      );
      expect(guide).toContain('溶ける・手を振るなどの動きは無い');
    }
    expect(ar360).toContain(
      '新しく置く雪だるまには rotation を書かない（x・z を変えると傾く）。すでに rotation のある雪だるまは、向きを直すとき以外は同じ値を書き続ける',
    );
    expect(imageTracking).toContain(
      '3D の形の snowman（雪だるま）は、底を画像の面に着けていつも立ち（tilt でも変わらない）、顔は画像の下の辺の側を向く',
    );
    expect(ar360).toContain('顔は体験する人の方を向くが、自転すると後ろを向く間がある');
    expect(imageTracking).toContain('正面から見る画像では帽子の上しか見えない');
  });

  it('360 度・画像トラッキングの進め方に、宝箱の使いどころと見え方の注意を含む（treasure-chest-shape.md の R6）', () => {
    const [ar360 = '', imageTracking = ''] = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 360 度の進め方'),
    ).split('## 画像トラッキングの進め方');
    expect(ar360).toContain('形に treasureChest（ふたが開いて金貨の見える宝箱）がある');
    expect(ar360).toContain('宝探し・謎解き・来店キャンペーンなど、見つけるゲームの的やゴール');
    expect(ar360).toContain('決めた順番で見つけるゲーム（findOrder）の最後の物');
    expect(ar360).toContain('茶（#8A4B22）が定番で、赤（#B3262E）・紺（#1F3A6B）も合う');
    expect(ar360).toContain(
      '金具の色は箱の色に合わせて金かこげ茶に自動で決まり、金貨は金・宝石は赤で、どれも選べない',
    );
    expect(ar360).toContain('ふたは開いたままで、押したときに開く動きは無い');
    expect(ar360).toContain('いつも前を見せたいときは spin を false にする');
    expect(ar360).toContain(
      '新しく置く宝箱と、ほかの形から宝箱に変える物には、height を 0.5 以下で書く（ばらばらでも書く',
    );
    expect(ar360).toContain(
      'らせんだけは height を書かず、高い所の宝箱は金貨が見えにくいことをユーザーに伝え',
    );
    expect(ar360).toContain(
      'すでに置いてある宝箱の height は、高さを直すとき以外は同じ値を書き続ける',
    );
    expect(ar360).toContain(
      '新しく置く宝箱には rotation を書かない（x・z を変えると傾く）。すでに rotation のある宝箱は、向きを直すとき以外は同じ値を書き続ける',
    );
    expect(imageTracking).toContain(
      '3D の形の treasureChest（宝箱）は、底を画像の面に着けていつも立ち（tilt でも変わらない）、前は画像の下の辺の側を向く',
    );
    expect(imageTracking).toContain('斜め上から見る画像がいちばん宝箱らしく見え');
    expect(imageTracking).toContain('正面から見る画像でも、箱の中の金貨は見える');
    expect(imageTracking).toContain(
      'color は茶（#8A4B22）が定番で、赤（#B3262E）・紺（#1F3A6B）も合う。金具の色は箱の色に合わせて金かこげ茶に自動で決まり、金貨と宝石の色も選べない',
    );
    expect(imageTracking).toContain('ふたは開いたままで、押したときに開く動きは無い');
  });

  it('画像トラッキングの進め方に、部品の登場の仕方の選び方と、選べないことを含む（part-appear.md の R6）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) =>
      l.startsWith('- 部品の登場の仕方（appear）'),
    );
    for (const words of [
      '絵本・物語・立体の看板は stand（寝た姿から起き上がる）',
      'drop（手前から落ちてくる）',
      'spin（回りながら現れる）',
      'stand の部品を前後に近く並べるときは、手前（y の小さい）の部品から順に出す',
      '速さ・弾む回数・消えるときの動きは選べない',
    ])
      expect(line).toContain(words);
  });

  it('画像トラッキングの進め方に、部品の出た後の動きの選び方と、選べないことを含む（part-motion.md の R8）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('motion で、出た後も続く動き'));
    for (const words of [
      '3D の形・画像・文字・リンクのボタン',
      'pulse（脈打つ）は押してほしいリンクのボタン',
      '見てほしい 1〜3 個だけに付ける',
      '動きの幅・速さは選べず、2 つは重ねられない',
      '省くと残り、やめるときは still を書く',
    ])
      expect(line).toContain(words);
  });

  it('画像トラッキングの進め方に、こすって出す部品を勧める場面と、できないことを含む（part-scratch.md の R11）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('scratch: true で'));
    for (const words of [
      '画像・文字の部品',
      'クーポン・来店の特典・新商品や新メニューのお披露目',
      '「はい」をもらってから付ける',
      '1〜3 個だけ',
      '必ず読んでほしい内容は隠さない',
      'その上にほかの部品を重ねない',
      '当たり・はずれ・人によって違う中身・1 回だけの制限は作れない',
      '「こすらずに見る」',
      'やめるときは false を書く',
    ])
      expect(line).toContain(words);
  });

  it('360 度・画像トラッキングの進め方に、だるまの使いどころと見え方の注意を含む（daruma-shape.md の R6）', () => {
    const [ar360 = '', imageTracking = ''] = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 360 度の進め方'),
    ).split('## 画像トラッキングの進め方');
    expect(ar360).toContain('形に daruma（顔と模様の付いただるま）がある');
    expect(ar360).toContain('正月・合格祈願・商売繁盛');
    expect(ar360).toContain('color を赤（#D7263D）にすると定番の見た目になる');
    expect(ar360).toContain('両目が入っていて、片目・目の無いだるまにはできない');
    expect(ar360).toContain('体の色（color）に合わせて金か赤に自動で決まり、選べない');
    expect(ar360).toContain('新しく置くだるまは spin を false にする');
    expect(ar360).toContain(
      '新しく置くだるまには rotation を書かない（x・z を変えると傾く）。すでに rotation のあるだるまは、向きを直すとき以外は同じ値を書き続ける',
    );
    expect(imageTracking).toContain(
      '3D の形の daruma（だるま）は、底を画像の面に着けていつも立ち（tilt でも変わらない）、顔は画像の下の辺の側を向く。壁のポスターのように正面から見る画像では頭の上しか見えないので、机に置くなど斜め上から見る画像でだけ使う',
    );
    expect(imageTracking).toContain('正月・合格祈願・商売繁盛など縁起物の体験に向く');
    expect(imageTracking).toContain('新しく置くだるまは spin を false にする');
    expect(imageTracking).toContain('両目が入っていて、片目・目の無いだるまにはできない');
    expect(imageTracking).toContain(
      '赤（#D7263D）が定番で、顔の縁取りと腹の模様の色は体の色に合わせて金か赤に自動で決まり、選べない',
    );
  });

  it('360 度の登場のしかたを選ぶ場面と、選べないことを含む（ar360-entrance-style.md の R8）', () => {
    const section = SYSTEM_PROMPT.slice(
      SYSTEM_PROMPT.indexOf('## 360 度の進め方'),
      SYSTEM_PROMPT.indexOf('## 画像トラッキングの進め方'),
    );
    expect(section).toContain(
      '- 登場のしかた（features.entrance）: 360 度の体験が始まると、オブジェクトは正面に近い物から 1 つずつ現れる（1.5 秒ほどで全部そろう）。書かなければふくらむ（pop）で、空から降ってくる（drop。プレゼント・クリスマス・お祝い）・下から浮き上がる（rise。風船・花・海の生き物）・くるっと回って現れる（spin。商品・コイン・宝石）・動きなし（none。落ち着いた展示）を選べる。体験の内容に合う動きがあるときに提案する（どの体験でも必ず聞く項目ではない）。全部の物が同じ動きになり、物ごとの動き・順番・速さは選べない。球のように回っても見た目の変わらない形だけのときは spin を勧めない',
    );
    // 前に書き出したページは古いランタイムのままなので、書き出し直さずに「付いている」と答えない
    expect(section).toContain(
      '登場の演出を頼まれて、いまの設定のままでよいときも、同じ設定で set_ar_config を呼んで書き出し直してから伝える（前に書き出したページには、書き出し直すまで付かないことがあるため）',
    );
  });

  it('写真の文字（ui.photoCaption）を伝え、ユーザーが話した文字だけを使わせる', () => {
    const tool = TOOLS[1];
    const schema = tool?.input_schema as unknown as {
      properties: {
        ui: { required: string[]; properties: Record<string, { type?: string }> };
      };
    };
    expect(schema.properties.ui.properties.photoCaption?.type).toBe('string');
    expect(schema.properties.ui.required).not.toContain('photoCaption');
    expect(tool?.description).toContain('写真の文字を消すときは ui.photoCaption に ""');
    // 道具の項目ごとの説明は Claude Code の経路に届かないので、指示にも書く
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('写真の文字（ui.photoCaption'));
    expect(line).toContain('撮影ボタンを出すときは');
    expect(line).toContain('入れるかも聞く');
    expect(line).toContain('30 文字まで');
    expect(line).toContain('ユーザーが話したものだけを書き、名前やハッシュタグを作らない');
  });

  it('写真の日付（ui.photoDate）を提案する場面と、選べないことを伝える（photo-date.md の R9）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('写真の日付（ui.photoDate'));
    expect(line).toContain('撮影ボタンを出すときは');
    expect(line).toContain('お祝い・旅行・季節の催し');
    expect(line).toContain('「2026.12.25」の形');
    expect(line).toContain('形・色・大きさ・場所は選べず、時刻は入れられない');
    expect(line).toContain('写真の文字に開催日が書いてあるなら、日付が 2 つ並ぶので勧めない');
    expect(line).toContain('書き出したページで撮った写真に入る');
  });

  it('写真の QR コード（ui.photoQr）を提案する場面と、入る条件・選べないことを伝える（photo-qr.md の R9）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('写真の QR コード（ui.photoQr'));
    expect(line).toContain('撮影ボタンを出すときは');
    expect(line).toContain('キャンペーン・観光・店の宣伝');
    expect(line).toContain('「QR コードから体験できます」');
    expect(line).toContain('大きさ・色・場所・読み取り先の URL は選べない');
    expect(line).toContain('会員番号など個人を見分ける値を URL に付けて配るなら使わない');
    expect(line).toContain('https:// で公開したページで撮ると入ることを伝える');
  });

  it('写真の枠（ui.photoFrame）の 14 種類と、合う場面・足せない枠を伝える（photo-frame.md の R8・photo-frame-season.md の R4・photo-frame-occasions.md の R4）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('写真の枠（ui.photoFrame'));
    expect(line).toContain('撮影ボタンを出すときは');
    for (const name of [
      'none（なし）',
      'white（白いふち）',
      'instant（インスタント写真風。下のふちが広い）',
      'color（LP の開始ボタンの色のふち）',
      'confetti（白いふちに紙吹雪）',
      'gold（生成りのふちに金の二重線）',
      'sakura（桃色のふちに桜の花。花見・入学・卒業・春の催し）',
      'snow（水色のふちに雪の結晶。冬の催し・クリスマス・雪まつり）',
      'hearts（桃色のふちにハート。バレンタイン・ブライダル・推し活）',
      'stars（紺のふちに星。七夕・夜空・宇宙・夜の催し）',
      'maple（生成りのふちに紅葉。秋の行楽・紅葉狩り・秋の味覚）',
      'halloween（紫のふちにかぼちゃとコウモリ。ハロウィンの催し）',
      'seigaiha（青い波を重ねた和柄の青海波。和食・旅館・お茶・夏祭り・海の催し）',
      'balloons（水色のふちに風船。誕生日・子ども向け・開店や周年のお祝い）',
    ]) {
      expect(line).toContain(name);
    }
    expect(line).toContain(
      'ロゴ・画像・自分で用意した絵の枠と、枠の色や太さを変えることはできない',
    );
    expect(line).toContain('書き出したページで撮った写真に付く');
  });

  it('描画が重い端末で細かさを下げることは、いつも付くことと、前のページは書き出し直すことを伝える（ar360-smooth-on-slow-device.md の R8）', () => {
    expect(SYSTEM_PROMPT).toContain(
      '360 度の体験は、描くのが間に合わないスマホでだけ、3D の画面の細かさを自動で下げて動きをなめらかに保つ（設定に書かなくてもいつも付き、消せない。文字・ボタンと撮った写真の細かさは変わらない）',
    );
    expect(SYSTEM_PROMPT).toContain(
      'カクつく・重いと相談されたら、同じ設定で書き出し直してから、付いていることを伝える（前に書き出したページには、書き出し直すまで付かないため。自分からは聞かない）。まだ一度も書き出していなければ、作るページにいつも付くと伝える。それでも重いときは、周囲の演出の量を少なめにする・花火を外すことを提案する。画像トラッキングには付かない',
    );
  });

  it('撮影ボタンのセルフタイマーは、いつも付くことと、前のページは書き出し直すことを伝える（photo-timer.md の R10）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('セルフタイマー'));
    expect(line).toContain('なし / 3 秒 / 10 秒');
    expect(line).toContain('いつも付く');
    expect(line).toContain('消したり秒数を変えたりできない');
    expect(line).toContain('書き出し直してから、付いていることを伝える');
  });

  it('set_ar_config の撮影ボタン（ui.photo）は場所を選べ、省いても前の値が残ると伝える（R26・決定 156）', () => {
    const tool = TOOLS[1];
    const schema = tool?.input_schema as unknown as {
      properties: {
        ui: {
          required: string[];
          properties: Record<string, { enum?: string[]; description?: string }>;
        };
      };
    };
    const ui = schema.properties.ui;
    expect(ui.properties.photo?.enum).toEqual(['none', 'top', 'bottom']);
    expect(ui.properties.photo?.description).toContain('撮影');
    // 既存のプロジェクトの設定には無いので、必須にしない
    expect(ui.required).not.toContain('photo');
    expect(tool?.description).toContain('ui.photo');
    expect(SYSTEM_PROMPT).toContain('ui.photo');
    expect(SYSTEM_PROMPT).toContain('撮影ボタン');
  });

  it('set_ar_config のクリアのメッセージ（features.completion）は必須にせず、出し方と作らない決まりを伝える（R27・決定 173）', () => {
    const tool = TOOLS[1];
    const schema = tool?.input_schema as unknown as {
      properties: {
        features: {
          required: string[];
          properties: Record<string, { properties?: Record<string, { enum?: string[] }> }>;
        };
      };
    };
    const features = schema.properties.features;
    expect(features.properties.completion?.properties?.type?.enum).toEqual(['none', 'message']);
    expect(features.required).not.toContain('completion');
    expect(tool?.description).toContain('features.completion');
    expect(SYSTEM_PROMPT).toContain(
      '見つけるゲームが ON なら、全部見つけた後に伝えたいこと（景品の受け取り方・お礼など）があるかを聞き、あればクリアのメッセージ（features.completion）を提案する。景品・クーポンの中身や受け取り方は、ユーザーが話したことだけを書き、作らない。クーポンコード・合言葉があるかも聞き、あれば文に混ぜずに features.completion.code（20 文字まで・改行なし）に書く（カードに大きく出て、「コピー」のボタンが付く）。コードもユーザーが話したものだけを書き、作らない。書くときは、全員に同じコードが出ること、遊ばなくてもページのソースから読めることを伝える（1 人 1 回だけ・当たった人だけに配るコードには向かない）。コードがあり、くじを引くような楽しさを足したいときは、コードを銀色の面で隠して指でこすると出てくるスクラッチ（features.completion.codeScratch）も勧められる。見せ方だけで、当たり・はずれは作れず、「こすらずに見る」を押せばこすらなくても見られることを伝える。カードには「もう一度遊ぶ」のボタンがいつも付き、最初から遊び直せる（店頭・イベントで順に遊ぶ、子どもが繰り返すなどの体験に向く。設定では消せない）。もう一度遊べるようにしてほしいと頼まれたら、クリアのメッセージのある設定で set_ar_config を呼んで書き出し直してから、付いていることを伝える（前に書き出したページには、書き出し直すまで付かないため）。撮影ボタン（ui.photo）も出していれば、カードに「記念写真を撮る」のボタンも付き、3 秒（タイマーで 10 秒を選んでいれば 10 秒）数えて撮った後にカードへ戻る（設定では消せない。これも、前に書き出したページには書き出し直すまで付かない）',
    );
  });

  it('set_image_tracking_config の形は検証の範囲（項目・部品の種類・形・プリセット）と合っている', () => {
    const tool = TOOLS[2];
    expect(tool?.description).toContain('画像トラッキング');
    expect(tool?.description).toContain('ユーザーの確認を取ってから呼ぶ');
    const schema = tool?.input_schema as {
      required: string[];
      properties: Record<
        string,
        {
          enum?: string[];
          items?: {
            properties: Record<string, { enum?: string[] }>;
            required: string[];
            description: string;
          };
        }
      >;
    };
    // arType はサーバーが付けるので、Claude には書かせない
    const fields = Object.keys(ImageTrackingConfigSchema.shape).filter((k) => k !== 'arType');
    expect(schema.required.sort()).toEqual(fields.sort());
    expect(Object.keys(schema.properties).sort()).toEqual(fields.sort());
    expect(schema.properties.preset?.enum).toEqual([...IMAGE_TRACKING_PRESET_IDS]);
    const part = schema.properties.parts?.items;
    expect(part?.properties.type?.enum).toEqual([...PART_TYPES]);
    expect(part?.properties.shape?.enum).toEqual([...OBJECT_SHAPES]);
    expect(part?.properties.appear?.enum).toEqual([...APPEARS]);
    // part-appear.md の R6
    expect(part?.properties.appear).toMatchObject({ description: APPEAR_DESCRIPTION });
    for (const words of [
      'stand（画像に寝た姿から、飛び出す絵本のように起き上がる。tilt が 30 以上の部品か shape で使う',
      'drop（手前から画像の上へ落ちてきて、一度弾む',
      'spin（画像の面と平行に 1 回転しながら大きくなる）',
    ])
      expect(APPEAR_DESCRIPTION).toContain(words);
    // part-scratch.md の R11
    expect(part?.properties.scratch).toEqual({
      type: 'boolean',
      description: SCRATCH_DESCRIPTION,
    });
    // part-motion.md の R8
    expect(part?.properties.motion).toMatchObject({
      enum: [...PART_MOTIONS],
      description: PART_MOTION_DESCRIPTION,
    });
    for (const words of [
      'shape・image・text・link だけ',
      '前に付けた動きは省くと残る',
      'still を書く',
      '1〜3 個だけ',
      '幅・速さは選べない',
    ])
      expect(PART_MOTION_DESCRIPTION).toContain(words);
    expect(part?.required).toEqual(['type', 'x', 'y', 'z', 'size', 'tilt', 'appear']);
    // URL を作らせない（R7）
    expect(part?.description).toContain(
      'ユーザーがこの会話で書いた https:// の URL をそのまま使う',
    );
    // LP は 360 度と同じ部品で組む
    const props = (n: number) =>
      (TOOLS[n]?.input_schema.properties ?? {}) as Record<string, unknown>;
    expect(props(2).lp).toBe(props(1).lp);
  });

  it('Claude Code の経路の入力は arType を持たない', () => {
    expect(Object.keys(ImageTrackingInput.shape)).not.toContain('arType');
    expect(Object.keys(ImageTrackingInput.shape)).toContain('parts');
  });

  // Claude に渡すツールの定義そのもの。説明文の範囲（文字数・個数・数値）は設定の検証と同じにする
  it('ツールの定義（説明文・範囲・必須項目）が仕様どおり', () => {
    expect(TOOLS.slice(0, 2)).toEqual([
      {
        name: 'ask_user',
        description:
          'ユーザーに質問カードを 1 枚出す。画面には質問文・選択肢（ボタン）・自由記述欄・送信ボタンが表示される。questions を渡すと、1 枚のカードに質問を 2〜4 個まとめて出し（まとめた質問）、text はその前置きの文になる。回答は質問ごとに「見出し: 答え」の行で返り、空欄の質問は「お任せ」になる。image を true にすると、アップロードのカード（「画像を選ぶ」と「画像を使わない」。動画・声のカードでは「動画を選ぶ」「動画を使わない」などになる。かざす画像のカードには「使わない」を出さない）になり、回答はアップロードしたファイルの名前か「〜を使わない」で返ってくる（purpose で用途を決める。かざす画像を用意できないときは、ユーザーがチャット欄で伝えてくる）。呼ぶとこの返答は終わり、ユーザーの回答がこのツールの結果として返ってくる。1 回の返答で 1 つだけ呼ぶ。',
        input_schema: {
          type: 'object',
          properties: {
            text: { type: 'string', description: '質問文（200 文字以内）' },
            options: {
              type: 'array',
              description: '選択肢（0〜8 個）。label は 1〜40 文字、value は英数字の短い識別子',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  value: { type: 'string' },
                  colors: {
                    type: 'array',
                    description:
                      '配色を選ぶ質問だけに付ける、見本の色（#RRGGBB を 1〜5 色）。画面では選択肢の上に、書いた順に左から並ぶ。LP なら背景・文字・ボタンの順、置く物なら物の色を書く。まとめた質問では使えない',
                    items: { type: 'string', description: '#RRGGBB' },
                    minItems: 1,
                    maxItems: 5,
                  },
                },
                required: ['label', 'value'],
                additionalProperties: false,
              },
            },
            multiple: { type: 'boolean', description: '複数選択できるか' },
            allowText: { type: 'boolean', description: '自由記述欄を出すか' },
            image: {
              type: 'boolean',
              description:
                'アップロードのカードにするか（LP の画像・ロゴ・LP の背景・360 度背景・かざす画像・部品の画像・説明の写真・動画・声が要るとき）。true のときは purpose を必ず付け、options を空、multiple と allowText を false にする。questions とは一緒に使えない',
            },
            purpose: {
              type: 'string',
              enum: ['lp', 'background', 'target', 'video', 'audio'],
              description:
                'アップロードのカードの用途（image が true のときは必須）。画像は JPEG・PNG・WebP・AVIF を選べる。lp = LP の画像・ロゴ・LP の背景・押すと出る説明の写真と、画像トラッキングの部品の画像・透過 PNG のキャラクター（5 MB・4096×4096 画素まで）、background = 360 度背景（10 MB・8192×4096 画素まで。回答で横:縦が 2:1 かどうかが返る）、target = 画像トラッキングのかざす画像（10 MB まで、短辺 480 画素以上・長辺 640〜4096 画素。回答で模様の少なさの注意が返ることがある）、video = 動画（映像が H.264 の MP4、50 MB・60 秒まで。グリーンバックのキャラクターの動画も）、audio = 声（MP3、5 MB・60 秒まで）',
            },
            questions: {
              type: 'array',
              description:
                'まとめた質問（2〜4 個、見出しは重ねない）。使うときは text を前置きの文にし、options を空、multiple と allowText を false にする。各質問は選択肢か自由記述のどちらかが要る',
              items: {
                type: 'object',
                properties: {
                  label: {
                    type: 'string',
                    description:
                      '見出し（20 文字以内。改行とコロンは使わない。回答の行の頭に付く）',
                  },
                  text: { type: 'string', description: '質問文（200 文字以内）' },
                  options: {
                    type: 'array',
                    description:
                      '選択肢（0〜8 個）。label は 1〜40 文字、value は英数字の短い識別子',
                    items: {
                      type: 'object',
                      properties: { label: { type: 'string' }, value: { type: 'string' } },
                      required: ['label', 'value'],
                      additionalProperties: false,
                    },
                  },
                  multiple: { type: 'boolean', description: '複数選択できるか' },
                  allowText: { type: 'boolean', description: '自由記述欄を出すか' },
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
        name: 'set_ar_config',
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
              description:
                'ページの説明文（0〜200 文字。ページの情報として埋め込み、LP には出さない）',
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
                    enum: ['slow', 'normal', 'fast'],
                    description:
                      '体験する人の周りを、同じ距離・高さのまま、正面から右へ回り続ける（省略は回らない）。slow は 120 秒・normal は 60 秒・fast は 30 秒で 1 周。azimuth や layout の位置から始まる。飛ぶ鳥・泳ぐ魚・惑星のような物や、動く的を探す見つけるゲームに使う。回る物は見つめても見つからない（押して見つける）。速さの違う物・回らない物とは途中で重なるので、height か distance を変える。書き直すときに省くと止まるので、回していた物には書き続ける',
                  },
                  motion: {
                    type: 'string',
                    enum: ['float', 'bounce', 'sway', 'pulse', 'still'],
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
                    description:
                      '押すと出る説明（省略は付けない。前に付けた説明は、ラベルが同じなら省いても残る。やめるときは null を書く）。「＋」の印が付き、押すと画面の下に見出しと文が出る。説明のある物が 2 つ以上なら「前へ」「次へ」で、objects に書いた順に読み進められる。見つけるゲームが ON なら、見つけたとき（はずれは押したとき）に出て、「＋」はその後に付く（「前へ」「次へ」は出ない）。heading は 1〜30 文字、text は 0〜200 文字。photo は、見出しと文の間に出す写真（アップロードした画像の名前。省略可。LP の画像と同じ 5 MB 以下・4096×4096 画素以下）。見出しが同じなら、省いても前の写真が残る。やめるときは空の文字を書く',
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
                type: {
                  type: 'string',
                  enum: ['ring', 'arc', 'front', 'scatter', 'spiral', 'manual'],
                },
                distance: { type: 'number' },
                width: { type: 'number' },
                seed: { type: 'integer' },
              },
              required: ['type'],
            },
            lp: {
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
                  description:
                    '背景。solid（color 1 色）/ gradient（from から to への 2 色）/ blurredPanorama（360 度背景、画像トラッキングではかざす画像をぼかして敷く）/ turningPanorama（360 度 AR だけ。体験の 360 度背景を、ぼかさずにゆっくり回して見せ、dim で暗くする。dim は必須で、0.5 くらいが読みやすい。文字の色は白などの明るい色にする。景色が見どころの体験や、開いた人の目を引きたい LP に合う）/ image（アップロードした画像 file を敷き、dim で暗くする。file と dim は必須）',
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
                  enum: ['none', 'fade', 'rise'],
                  description:
                    '部品の現れ方。ページを開いたとき、文と部品が上から順に 0.6 秒ずつかけて現れる。画面の下に隠れている部品は、スクロールして見えたときに現れる。none（動かさない）/ fade（ふわっと）/ rise（下から浮かび上がる）。開始ボタンと背景は動かない。省くと前の値が残る（やめるときは none を書く）。一度も書いていなければ none',
                },
                pattern: {
                  type: 'string',
                  enum: [
                    'none',
                    'dots',
                    'stripes',
                    'check',
                    'waves',
                    'asanoha',
                    'stars',
                    'hearts',
                    'confetti',
                  ],
                  description:
                    '背景に敷く模様。none（なし）/ dots（水玉）/ stripes（しま）/ check（市松）/ waves（青海波）/ asanoha（麻の葉）/ stars（星）/ hearts（ハート）/ confetti（紙吹雪）。色はボタンの色をうすく重ねる。background が solid・gradient のときだけ出る。省くと前の値が残る（やめるときは none を書く）。一度も書いていなければ none',
                },
                buttonMotion: {
                  type: 'string',
                  enum: ['none', 'ripple', 'shine'],
                  description:
                    '開始ボタンの動き。どこを押せば始まるかに目を向ける。none（動かさない）/ ripple（ボタンの周りに輪が広がる）/ shine（ボタンの上を光が横切る）。ボタンの場所と大きさは動かない。省くと前の値が残る（やめるときは none を書く）。一度も書いていなければ none',
                },
                headingMark: {
                  type: 'string',
                  enum: ['none', 'marker', 'underline', 'rays'],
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
                            icon: {
                              type: 'string',
                              enum: [
                                'phone',
                                'scan',
                                'camera',
                                'search',
                                'store',
                                'pin',
                                'ticket',
                                'gift',
                                'stamp',
                                'pencil',
                                'mail',
                                'calendar',
                                'bag',
                                'share',
                                'check',
                                'none',
                              ],
                            },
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
                                look: { type: 'string', enum: ['filled', 'line'] },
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
                      plate: {
                        type: 'boolean',
                        description: 'ロゴの並びのロゴの後ろに白い地を敷くか',
                      },
                      before: { type: 'string' },
                      beforeLabel: { type: 'string' },
                      after: { type: 'string' },
                      afterLabel: { type: 'string' },
                      shape: { type: 'string', enum: ['wide', 'square', 'tall'] },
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
            },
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
                  enum: [
                    'none',
                    'white',
                    'instant',
                    'color',
                    'confetti',
                    'gold',
                    'sakura',
                    'snow',
                    'hearts',
                    'stars',
                    'maple',
                    'halloween',
                    'seigaiha',
                    'balloons',
                  ],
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
                fireworkColors: {
                  type: 'array',
                  items: { type: 'string', description: '#RRGGBB' },
                  maxItems: 3,
                  description:
                    '花火の色（#RRGGBB を 1〜3 色）。1 発が 1 色で、書いた順に 1 発ずつ入れ替わる（ハート・しだれもこの色になる）。会社・チーム・推しの色や、紅白など、色を決めたいときだけ書く。書かなければ 7 色（ハートは赤、しだれは金）。黒・紺などの暗い色は夜の景色で、白は明るい景色や白い画像の上で見えにくい。fireworks が true のときだけ効く。省くと前の値が残る（7 色に戻すときは [] を書く）',
                },
                walking: { type: 'boolean', description: '歩数（PC は W・S キー）で前後に移動' },
                ambient: {
                  type: 'object',
                  description:
                    '周囲の演出（パーティクル）。1 種類だけ。type が none 以外のときは colors（#RRGGBB を 1〜3 個。粒ごとに均等に割り当てる）と amount（few 少なめ / normal ふつう / many 多め）が必須。none のときは colors と amount を書かない。花火とは併用できる',
                  properties: {
                    type: {
                      type: 'string',
                      enum: [
                        'none',
                        'snow',
                        'petals',
                        'confetti',
                        'sparkle',
                        'bubbles',
                        'hearts',
                        'leaves',
                        'notes',
                        'stars',
                        'rain',
                        'lanterns',
                        'butterflies',
                        'fireflies',
                        'shootingStars',
                        'rosePetals',
                        'feathers',
                        'balloons',
                      ],
                      description:
                        'none なし / snow 雪 / petals 桜の花びら / confetti 紙吹雪 / sparkle きらめき / bubbles シャボン玉 / hearts ハート / leaves 落ち葉 / notes 音符 / stars 星 / rain 雨 / lanterns 空へ昇るランタン / butterflies 舞う蝶 / fireflies ゆっくり明滅して漂うホタル / shootingStars 夜空を流れる流れ星 / rosePetals 舞い落ちるバラの花びら / feathers ゆらゆら落ちる羽 / balloons 空へ昇る風船',
                    },
                    colors: {
                      type: 'array',
                      items: { type: 'string', description: '#RRGGBB' },
                      minItems: 1,
                      maxItems: 3,
                    },
                    amount: { type: 'string', enum: ['few', 'normal', 'many'] },
                  },
                  required: ['type'],
                },
                completion: {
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
                },
                tap: {
                  type: 'string',
                  enum: ['none', 'confetti', 'sparkle', 'hearts', 'stars', 'petals', 'notes'],
                  description:
                    '押したときの演出。オブジェクトを押すと（見つけるゲームでは、見つめて・近づいて見つけたときも）その物から粒が弾ける。none（出さない）/ confetti（紙吹雪）/ sparkle（きらめき）/ hearts（ハート）/ stars（星）/ petals（桜の花びら）/ notes（音符）。色は自動で決まり（petals はいつも桜色、ほかは置いたオブジェクトの色）、選べない。省くと前の値が残る（消すときは none を書く）',
                },
                entrance: {
                  type: 'string',
                  enum: ['pop', 'drop', 'rise', 'spin', 'none'],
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
                  maxItems: 3,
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
                  enum: [
                    'none',
                    'waves',
                    'rain',
                    'wind',
                    'birds',
                    'insects',
                    'underwater',
                    'stream',
                    'fire',
                    'cicadas',
                    'windchime',
                    'musicbox',
                    'matsuri',
                    'sleigh',
                  ],
                  description:
                    '環境音。体験の間、景色に合う音を小さく流し続ける。none（流さない）/ waves（波。海辺・港）/ rain（雨）/ wind（風。雲の上・草原・雪景色・砂漠・遺跡）/ birds（小鳥。昼の森・草原・庭・桜並木）/ insects（虫の声。夏や秋の夜・星空）/ underwater（水の中。泡の音）/ stream（川のせせらぎ。和の庭・竹林・川辺・渓流・温泉）/ fire（たき火。暖炉のある部屋・たいまつ・キャンプ）/ cicadas（セミの声。夏の昼・田んぼ）/ windchime（風鈴。和室・夏の涼しさ）。この製品のために作った短い曲（景色ではなく題材に合わせて選ぶ）は musicbox（オルゴール。誕生日・記念日・思い出・子ども向け）/ matsuri（お祭りの太鼓。夏祭り・縁日・和の催し）/ sleigh（冬の鈴。クリスマス・冬のセール）。曲名のある曲・歌・音声ファイルは流せない。流すときは ui.sound も top か bottom にして、体験する人が消せるようにする。省くと前の値が残る（消すときは none を書く）',
                },
                tapSound: {
                  type: 'string',
                  enum: ['none', 'pop', 'bell', 'sparkle', 'water', 'drum', 'koto', 'coin'],
                  description:
                    '押したときの音。物を押すと（見つけるゲームでは、見つめて・近づいて見つけたときも）その物から 1 回鳴る。none（鳴らさない）/ pop（ポン。子ども向け・ポップな体験）/ bell（ベル。お祝い・クリスマス）/ sparkle（キラキラ。宝石・星・魔法）/ water（水のしずく。海・水辺）/ drum（太鼓。祭り・和の体験）/ koto（琴。和の体験・お正月）/ coin（ゲームのコイン。見つけるゲーム・宝探し）。高さは置いた順に自動で変わり（太鼓は同じ高さ）、選べない。省くと前の値が残る（消すときは none を書く）',
                },
                clearSound: {
                  type: 'string',
                  enum: ['none', 'fanfare', 'chime', 'taiko'],
                  description:
                    'クリアの音。見つけるゲームで全部見つけたときに、お祝いの音が 1 回鳴る。none（鳴らさない）/ fanfare（ファンファーレ。宝探し・ゲーム・子ども向け）/ chime（お祝いの鐘。お祝い・クリスマス・上品な体験）/ taiko（和太鼓。祭り・お正月・和の体験）。見つけるゲームが ON のときだけ効く。省くと前の値が残る（消すときは none を書く。見つけるゲームを OFF にした書き出しでは残らない）',
                },
              },
              required: ['findGame', 'spatialAudio', 'fireworks', 'walking'],
            },
            preset: {
              type: 'string',
              enum: ['showcase', 'treasureHunt', 'seasonal', 'celebration', 'skyFireworks'],
              description: 'どのプリセットから始めたか（ユーザーが選んだもの）',
            },
          },
          required: [
            'title',
            'description',
            'background',
            'objects',
            'layout',
            'features',
            'lp',
            'ui',
          ],
        },
      },
    ]);
  });
});

describe('BAD_QUESTION', () => {
  it('見本を付ける値の前置きをすべて挙げる（足し忘れると、断られた質問を Claude が直せない）', () => {
    const files = globSync('src/lib/{ar/*Samples,ar360/lpThemes}.ts');
    expect(files.length).toBeGreaterThan(8);
    for (const file of files) {
      const prefixes = [...readFileSync(file, 'utf8').matchAll(/PREFIX = '([a-z]+-)'/g)];
      expect(prefixes, file).not.toEqual([]);
      for (const [, prefix] of prefixes) expect(BAD_QUESTION, file).toContain(prefix);
    }
  });

  it('選択肢の文字数の上限も伝える（上限を超えた質問を Claude が直せるように）', () => {
    expect(BAD_QUESTION).toBe(
      '質問の形が正しくありません。text は 1〜200 文字、選択肢は 8 個まで（label と value は各 1〜40 文字。value は重ねない。colors は #RRGGBB を 1〜5 色で、付けた質問と、value が look-・season-・partseason- で始まる質問の文と label には色コードを書かない。value が shape-・particle-・pattern-・frame-・sound-・tapsound-・layout-・season-・partseason-・lpblock-・lphead-・lpgo-・tapburst-・tapfall-・foundlight-・motion-・entrance-・appear-・look-・preset- のどれかで始まる質問の文と label には、その前置きを書かない。value が look-・particle-・pattern-・frame-・sound-・tapsound-・layout-・season-・partseason-・lphead-・lpgo-・tapburst-・tapfall-・foundlight-・motion-・entrance-・appear- で始まる選択肢を出すときは multiple を false にし、look-・pattern-・frame-・sound-・tapsound-・layout-・season-・partseason-・lpblock-・lphead-・lpgo-・tapburst-・tapfall-・foundlight-・motion-・entrance-・appear- の選択肢には colors を付けず、season- と partseason-、lphead- と lpgo-、tapburst- と tapfall- は 1 つの質問に混ぜない）、選択肢か自由記述のどちらかが必要です。questions を使うときは 2〜4 個、見出しは 1〜20 文字で重ならないようにし、text の側には選択肢・複数選択・自由記述・画像を付けません。アップロードのカード（image: true）には purpose（lp・background・target・video・audio のどれか）が必要です。',
    );
    const label = (n: number) => ({
      text: '？',
      options: [{ label: 'あ'.repeat(n), value: 'a' }],
      multiple: false,
      allowText: false,
    });
    expect(parseQuestion('q', label(40))).not.toBeNull();
    expect(parseQuestion('q', label(41))).toBeNull();
  });
});

describe('prompt', () => {
  it('まとめた質問の答えからプリセットを提案させ、途中で変えるときは決めた設定を残させる（R24）', () => {
    // まとめた質問のカードの後に、プリセットを選択肢で提案する（決定 126）
    expect(SYSTEM_PROMPT).toContain(
      '2. 次の ask_user で、カードの答え（特に用途）に合うプリセットを、360 度と画像トラッキングの両方の中から 1〜3 個、合う理由を添えて選択肢で提案する（questions は使わない）',
    );
    // 機能はまとめた質問の答えを優先する（決定 127）
    expect(SYSTEM_PROMPT).toContain(
      '3. 選ばれたプリセットの初期値（機能・並べ方の型・体験中の画面）から始め、カードの答えで上書きする。機能はカードで選んだ答えを優先し、「お任せ」のときだけプリセットの機能を使う。体験中の画面は選んだ機能で出せる部品だけにする（見つけるゲームが OFF なら見つけた数・照準を、立体音響・花火・環境音・押したときの音・クリアの音がどれも無ければ音のボタンを出さない）。',
    );
    expect(SYSTEM_PROMPT).toContain(
      '途中でプリセットを変えるときは、タイトル・背景・オブジェクト・LP など決めた設定は残し、新しいプリセットで変わる所（機能・並べ方・体験中の画面）を提案して確認を取ってから変える',
    );
    expect(SYSTEM_PROMPT).toContain(
      '選択肢の value は preset- にプリセットの値をつなげたもの（例: 宝探しなら preset-treasureHunt）、label は「プリセット名（360 度 / 画像トラッキング）：合う理由」を 40 文字以内にする。この質問の選択肢',
    );
    // 元にした事例の名前は、どの文にも書かない。聞かれても出さない（決定 133〜135）
    expect(SYSTEM_PROMPT).toContain(
      '- プリセットの元にした事例に出てくる固有名詞（会社・施設・サービス・イベント・キャンペーンの名前）は、合うプリセットを選ぶ手がかりにだけ使い、ユーザーに見える文のどこにも自分から書かない。チャットの返答・質問・選択肢と、set_ar_config・set_image_tracking_config で書くすべての文言（タイトル・説明文・オブジェクトの名前・LP の文言・画像の代わりの文・部品の文字など。生成したページに出る）が対象で、最初の提案・途中でプリセットを変えるとき・プリセットを紹介するときも同じ（「〇〇のキャンペーンのように」と書かない）。何を参考にしたかを聞かれても名前は出さず、「世の中で運用された事例を元にした型」とだけ答える。ユーザーが自分で書いた名前（自分の会社・施設名など）は、そのまま使ってよい',
    );
    expect(SYSTEM_PROMPT).not.toContain('提案の文・選択肢では触れない');
    expect(SYSTEM_PROMPT).toContain(
      '返答・質問・選択肢は必ず日本語で書く（ユーザーは英語を読めない）。ツールを呼ぶ前の短い文や段取りのメモ（Next: など）も英語で書かない',
    );
    // 見本の画像の付く形で聞かせる（preset-choice-samples.md の R5）
    expect(SYSTEM_PROMPT).toContain(
      '画面でそれぞれの選択肢にできあがりの見本の画像が付き、ユーザーは絵を見て 1 つ選べる（multiple は false・allowText は true にする）。途中でプリセットを変える候補を出すときも、いまのプリセットを除いて、この質問と同じ形で聞く。見本の絵に出ている物・色・景色・文字は例なので、そのとおりのものができるとは言わない',
    );
    // プリセットの値は提案の質問の選択肢だけに使う
    expect(SYSTEM_PROMPT).toContain(
      'この質問の選択肢はプリセットだけにし、ほかの形の希望は自由記述で受ける。型を選ぶ質問以外では、選択肢の value にプリセットの値（showcase など）を使わず、preset- でも始めない',
    );
    expect(SYSTEM_PROMPT).toContain(
      '頼まれていない項目（タイトル・説明文など）は変えない。プリセットを変えるときの確認の質問文には、変わる所と残る所を書く',
    );
    expect(SYSTEM_PROMPT).toContain(presetGuide());
    // 既存のプロジェクト（記録が無い）と、書き忘れたときの扱い（決定 113・120・121）
    expect(SYSTEM_PROMPT).toContain('preset の無い設定は showcase から始めたものとして扱う');
    expect(SYSTEM_PROMPT).toContain(
      'preset・features.ambient・ui.photo・ui.photoCaption・ui.photoDate・ui.photoQr・ui.photoFrame・features.completion・features.tap・features.entrance・features.findOrder・features.hideNames・features.findHint・features.clearScene・features.sceneTour・features.pickUp・features.autoLook・features.linkLine・features.fireworkColors・features.ambientSound・features.tapSound・features.clearSound を省くと前の値が残る。周囲の演出を消すときは features.ambient に { "type": "none" }、撮影ボタンを消すときは ui.photo に "none"、写真の文字を消すときは ui.photoCaption に ""、写真に日付を入れるのをやめるときは ui.photoDate に false、写真に QR コードを入れるのをやめるときは ui.photoQr に false、写真の枠を消すときは ui.photoFrame に "none"、クリアのメッセージを消すときは features.completion に { "type": "none" }、クリアのカードのコードを消すときは features.completion.code に ""、押したときの演出を消すときは features.tap に "none"、登場のしかたを元のふくらむ動きに戻すときは features.entrance に "pop"、見つける順番をやめるときは features.findOrder に、名前を隠すのをやめるときは features.hideNames に、見つからないときのヒントをやめるときは features.findHint に false、全部見つけても景色を変えないときは features.clearScene に "none"、景色めぐりをやめるときは features.sceneTour に []、手に取って見るのをやめるときは features.pickUp に false、自動で見回すのをやめるときは features.autoLook に false、置いた物をつなぐ線をやめるときは features.linkLine に false、花火の色を 7 色に戻すときは features.fireworkColors に []、環境音を消すときは features.ambientSound に "none"、押したときの音を消すときは features.tapSound に "none"、クリアの音を消すときは features.clearSound に "none" を書く。preset を変えた書き出しでは、features.ambient を省くと演出なしになる（新しいプリセットの演出を書く）。見つけるゲームを OFF にした書き出しでは features.completion を、撮影ボタンを出さない書き出しでは ui.photoCaption・ui.photoDate・ui.photoQr・ui.photoFrame を引き継がない',
    );
    // 並べ方を変えるときは、手で置いた位置が変わることを伝えて確かめる（決定 123）
    expect(SYSTEM_PROMPT).toContain(
      '並べ方が manual（1 つずつ場所を決めた）のときに並べ方を変えるなら、手で置いた位置が変わることをはっきり伝えて確認を取る',
    );
    expect(SYSTEM_PROMPT).toContain(
      '周囲の演出（雪・桜・紙吹雪・きらめき・シャボン玉・ハート・落ち葉・音符・星・雨・ランタン・蝶・ホタル・流れ星・バラの花びら・羽・風船から 1 つ）',
    );
    // 雨・虹を提案してよい場面（決定 252・253）
    expect(SYSTEM_PROMPT).toContain(
      'ユーザーが雨・梅雨・雨上がりを話したときは、周囲の演出の雨（rain）を提案してよい',
    );
    // ランタンを提案してよい場面（ambient-lantern.md の R8）
    expect(SYSTEM_PROMPT).toContain(
      '夜の体験・ランタン祭り・観光・イルミネーション・願いごとなどの体験なら、周囲の演出のランタン（lanterns。明かりのともった紙のランタンが空へ昇る）を提案してよい。夜空の背景に合う。押して飛ばす・文字や絵を入れることはできない。追悼・慰霊の体験では自分からは提案しない（頼まれたら付ける）',
    );
    // 蝶を提案してよい場面（ambient-butterfly.md の R8）
    expect(SYSTEM_PROMPT).toContain(
      '花・庭園・植物園・春・自然・ブライダル・美容などの体験なら、周囲の演出の蝶（butterflies。羽ばたきながら周りを舞う）を提案してよい。押す・物や手にとまらせる・羽の模様を変えることはできない。集める・見つける的にしたいときは、オブジェクトで作る',
    );
    // ホタルを提案してよい場面（ambient-firefly.md の R8）
    expect(SYSTEM_PROMPT).toContain(
      '夏の夜・川辺・里山・温泉や旅館・キャンプ・癒やしなどの体験なら、周囲の演出のホタル（fireflies。低い所をゆっくり漂い、ふわっと光っては消える）を提案してよい。夜や暗い景色に合い、川のせせらぎや虫の声の環境音とも合う。明るい所では光が目立たないので、背景が夜や暗い景色のときか、アップロードした画像が暗い色だとユーザーが話したときだけ提案する（頼まれたら、明るい背景では目立たないことを伝えて付ける）。押す・捕まえる・光る速さを変えることはできない。集める・見つける的にしたいときは、オブジェクトで作る',
    );
    // 明るい所では見えない演出を、見本の候補に入れてよいとき（同 R8）
    expect(SYSTEM_PROMPT).toContain(
      'ホタル（fireflies）と流れ星（shootingStars）の光も、明るい所では目立たない。この 3 つを候補に入れるのは、いまの背景が夜や暗い景色のとき',
    );
    expect(SYSTEM_PROMPT).toContain(
      '流れ星は、360 度の背景が屋内の景色（宇宙船の中も）なら候補に入れない',
    );
    // 流れ星を提案してよい場面（ambient-shooting-star.md の R8）
    expect(SYSTEM_PROMPT).toContain(
      '星に願いを・七夕・クリスマスの夜・天体観測・宇宙・プロポーズや記念日などの体験なら、周囲の演出の流れ星（shootingStars。空を光の筋が時々流れる）を提案してよい。提案するのは、背景が空の見える屋外の夜の景色のときか、アップロードした画像が暗い色だとユーザーが話したときだけにする（頼まれたら、明るい背景では目立たないこと、屋内の景色（宇宙船の中も）では天井や壁の前を流れて見えることを伝えて付ける）。少し見上げると多く見える。押す・願いごとを書く・流れる向きや速さを変えることはできない',
    );
  });

  it('バラの花びらと羽を提案してよい場面を指示する（ambient-rose-feather.md の R8）', () => {
    expect(SYSTEM_PROMPT).toContain(
      'ブライダル・プロポーズ・記念日・バレンタイン・母の日・バラ園・コスメや香水などの体験なら、周囲の演出のバラの花びら（rosePetals。フラワーシャワーのように舞い落ちる）を提案してよい。押す・手に取る・床に積もらせることはできない',
    );
    expect(SYSTEM_PROMPT).toContain(
      '天使や翼・ブライダル・癒やし・睡眠や寝具・スキンケアなど、軽さややわらかさを伝える体験なら、周囲の演出の羽（feathers。ゆらゆら揺れながらゆっくり落ちる）を提案してよい。押す・手に取る・床に積もらせることはできない。追悼・慰霊の体験では自分からは提案しない（頼まれたら付ける）',
    );
    expect(SYSTEM_PROMPT).toContain(
      '画像トラッキングに羽を付けて書き出したときは、羽が小さく写るので、白地の画像の上では白や淡い色の羽が見えにくいことと、金や水色など別の色に変えられることを一言伝える（色は断りなく変えない）',
    );
  });

  it('風船の演出を提案してよい場面と、物の風船との使い分けを指示する（ambient-balloon.md の R8）', () => {
    expect(SYSTEM_PROMPT).toContain(
      '開店・周年・誕生日・卒業や入学・式典・スポーツの優勝・子ども向けの催しなど、お祝いの体験なら、周囲の演出の風船（balloons。色とりどりの風船が周り一面で空へ昇る）を提案してよい。押す・割る・文字やロゴを入れることはできない。押したり見つけたりする風船は、物の形の風船（balloon）で作る。追悼・慰霊の体験では自分からは提案しない（頼まれたら付ける）',
    );
  });

  it('アセットの方向性をプレビューで確認してから進めるよう指示する', () => {
    expect(SYSTEM_PROMPT).toContain(
      '方向性を言葉で提案し、set_ar_config で書き出してプレビューを見てもらい',
    );
    expect(SYSTEM_PROMPT).toContain('「画像を添付」');
    expect(SYSTEM_PROMPT).not.toContain('360 度画像を添付');
    expect(SYSTEM_PROMPT).toContain(
      '5. 背景・オブジェクト・並べ方・LP・体験中の画面は、それぞれ**方向性を言葉で提案し',
    );
  });

  it('最初のカードの「オブジェクト」は、見本の付く形の選択肢で聞かせる（first-card-shape-samples.md の R5）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('見出し「オブジェクト」')) ?? '';
    expect(line).toContain('4〜6 個入れ、value を shape- に shape の値をつなげたもの');
    expect(line).toContain('label を形の名前だけにする');
    expect(line).toContain('複数選択にし、質問文で、絵の色は例であることを伝える');
  });

  it('最初は土台をまとめた質問で聞き、その後は 1 問ずつ聞かせる', () => {
    expect(SYSTEM_PROMPT).toContain(
      '最初の ask_user は、questions で次の 4 問をちょうど 1 問ずつ、この見出しでまとめて聞く（分けたり、別の項目に差し替えたりしない）',
    );
    expect(SYSTEM_PROMPT).toContain('- 見出し「用途」: どんな体験にしたいか（用途・テーマ）');
    expect(SYSTEM_PROMPT).toContain(
      '- 見出し「雰囲気」: 背景にしたい場面（場所・季節・時間帯・雰囲気）。雰囲気と背景は 1 問にまとめる',
    );
    expect(SYSTEM_PROMPT).toContain(
      '- 見出し「オブジェクト」: 浮かべるもののイメージ（形・色・数）',
    );
    expect(SYSTEM_PROMPT).toContain(
      '- 見出し「機能」: 欲しい機能（見つけるゲーム・立体音響・花火・歩いて近づく・周囲の演出（雪・桜・紙吹雪・きらめき・シャボン玉・ハート・落ち葉・音符・星・雨・ランタン・蝶・ホタル・流れ星・バラの花びら・羽・風船から 1 つ））。複数選択にする',
    );
    expect(SYSTEM_PROMPT).toContain(
      'タイトルと説明文・背景・オブジェクトの案をまとめて set_ar_config で書き出し',
    );
    expect(SYSTEM_PROMPT).toContain('その後は ask_user で 1 つずつ確かめる');
    // 機能は最初のカードで聞いたので、後からは聞き直さず調整だけにする
    expect(SYSTEM_PROMPT).toContain(
      '- 体験の機能は最初のカードの答えとプリセットで決め、聞き直さない。体験の目的に合わせて足す・外すほうがよいときだけ提案する',
    );
    expect(SYSTEM_PROMPT).not.toContain(
      '- 体験の機能（見つけるゲーム・立体音響・花火・歩いて近づく）。全部を順に聞かず',
    );
    expect(SYSTEM_PROMPT).toContain('「お任せ」');
    expect(SYSTEM_PROMPT).not.toContain('ask_user で 1 つずつヒアリングする');
  });

  it('LP・並べ方・画面の部品は決まった形を押しつけず、体験の目的から提案させる', () => {
    expect(SYSTEM_PROMPT).toContain(
      'LP のデザイン、オブジェクトの並べ方、体験中の画面の部品は決まった形が無く、ユーザーの体験の目的に合わせて一から提案して決めます。',
    );
    expect(SYSTEM_PROMPT).toContain('体験に要るものだけ出す');
    expect(SYSTEM_PROMPT).not.toContain('ぐるっと囲むように');
    // AR の種類はヒアリングの答えから決めるので、開始の文では種類を決めない（R1）
    expect(START_MESSAGE).toBe('AR のページを作りたいです。ヒアリングを始めてください。');
  });
});

describe('画像トラッキングの新しい部品・演出（R21〜R25）', () => {
  const schema = TOOLS[2]?.input_schema as unknown as {
    properties: {
      parts: {
        description: string;
        items: {
          description: string;
          properties: Record<string, { enum?: string[]; description?: string }>;
        };
      };
      features: {
        required: string[];
        properties: { tap: { description: string; properties: { type: { enum: string[] } } } };
      };
      ui: { properties: { sound: { description: string } } };
    };
  };

  it('ツールの説明に、ページ送り・ナレーション・待ち時間・回る動き・タップの演出がある', () => {
    const { parts, features, ui } = schema.properties;
    expect(parts.description).toContain(
      '動画・キャラクター・ページ送り・ナレーションはそれぞれ 1 つまで',
    );
    expect(parts.items.description).toContain('slides（files ページにする画像 2〜10 枚');
    expect(parts.items.description).toContain('narration（file 声の MP3');
    // 画像トラッキングの 3D の形には向きの項目が無く、矢印は右だけを指す（決定 218）
    expect(parts.items.description).toContain(
      'shape（shape・color・spin 自転するか。arrow は右（→）だけを指し、向きは変えられない。案内に使う矢印は spin を false にする（自転すると指す向きが変わる）。fish（魚）・bird（鳥）も右を向く（変えられない）。orbit で回すと、頭を進む向き（反時計回り）に向けて泳ぐ・飛ぶ（spin を false にする。true だとその場で自転する）。画像の面にいつも立ち（tilt でも変わらない）、壁のポスターのように正面から見る画像では上の縁しか見えず魚・鳥と分からないので、机に置くなど斜め上から見る画像でだけ使う）',
    );
    expect(parts.items.properties.delay?.description).toContain('0〜10');
    expect(parts.items.properties.orbit?.enum).toEqual(['slow', 'normal', 'fast']);
    expect(parts.items.properties.orbit?.description).toContain('shape・image・text だけ');
    expect(features.properties.tap.properties.type.enum).toEqual([
      'none',
      'confetti',
      'sparkle',
      'hearts',
      'stars',
    ]);
    expect(features.properties.tap.description).toContain('色は 1〜3 色');
    // 書かなくてもよい（既存の設定をそのまま通す。決定 79）
    expect(features.required).toEqual(['fireworks', 'ambient']);
    expect(ui.properties.sound.description).toBe(
      '音のオン・オフ。動画・ナレーション・声のあるキャラクター・押したときの音（features.tapSound）・環境音（features.ambientSound）のどれかがあるときだけ出せる',
    );
  });

  it('ツールの入力の形に、新しい部品の種類・ページの画像の並び・新しいプリセットがある', () => {
    const { parts } = schema.properties;
    expect(parts.items.properties.type?.enum).toEqual([
      'video',
      'image',
      'shape',
      'text',
      'card',
      'character',
      'link',
      'slides',
      'narration',
    ]);
    expect(parts.items.properties.files).toEqual({ type: 'array', items: { type: 'string' } });
    const preset = (schema.properties as unknown as { preset: { enum: string[] } }).preset;
    expect(preset.enum.slice(4)).toEqual(['fireworks', 'guideVideo', 'popUpBook', 'slideshow']);
  });

  it('Claude に伝える 1 周の秒数は、生成ページが回す秒数と同じ（決定 76）', () => {
    const runtime = readFileSync('runtime/image-tracking.js', 'utf8');
    expect(runtime).toContain('const ORBIT_SECONDS = { slow: 20, normal: 10, fast: 5 };');
    expect(schema.properties.parts.items.properties.orbit?.description).toContain(
      'slow は 20 秒・normal は 10 秒・fast は 5 秒で 1 周',
    );
  });

  it('かざす画像を PC の画面に出すかを、2 つの経路のどちらにも同じ説明で伝える（lp-target-on-pc.md の R7）', () => {
    const target = schema.properties as unknown as {
      target: {
        properties: { showOnPc: { type: string; description: string } };
        required: string[];
      };
    };
    const { showOnPc } = target.target.properties;
    expect(showOnPc.type).toBe('boolean');
    expect(showOnPc.description).toContain('省くと前の値が残るので、やめるときは false を書く');
    expect(target.target.required).toEqual(['file']);
    expect(ImageTrackingInput.shape.target.shape.showOnPc.description).toBe(showOnPc.description);
  });

  it('画像トラッキングの押したときの音を、2 つの経路のどちらにも同じ説明で、プロンプトには勧めどきとできないことを伝える（image-tracking-tap-sound.md の R9）', () => {
    const { features } = schema.properties as unknown as {
      features: { properties: { tapSound: { enum: string[]; description: string } } };
    };
    const { tapSound } = features.properties;
    expect(tapSound.enum).toEqual([...TAP_SOUNDS]);
    expect(tapSound.description).toContain('省くと前の値が残る（消すときは none を書く）');
    expect(ImageTrackingInput.shape.features.shape.tapSound.description).toBe(tapSound.description);
    const line = SYSTEM_PROMPT.split('\n').find((l) =>
      l.startsWith('- 押したときの音（features.tapSound）は、画像が見えている間に'),
    );
    expect(line).toContain('タップの演出と一緒に提案する');
    expect(line).toContain('動画・声が流れている間は、小さく重ねて鳴る');
    expect(line).toContain('音声ファイル（録音した声や曲）は選べない');
    expect(SYSTEM_PROMPT).toContain(
      '音のボタン（ui.sound）は、動画・ナレーション・声のある部品・押したときの音（features.tapSound）・環境音（features.ambientSound）のどれかがあるときだけ出せる',
    );
  });

  it('画像トラッキングの環境音を、2 つの経路のどちらにも同じ説明で、プロンプトには勧めどきとできないことを伝える（image-tracking-ambient-sound.md の R9）', () => {
    const { features } = schema.properties as unknown as {
      features: { properties: { ambientSound: { enum: string[]; description: string } } };
    };
    const { ambientSound } = features.properties;
    expect(ambientSound.enum).toEqual([...AMBIENT_SOUNDS]);
    expect(ambientSound.description).toContain('省くと前の値が残る（消すときは none を書く）');
    expect(ImageTrackingInput.shape.features.shape.ambientSound.description).toBe(
      ambientSound.description,
    );
    const line = SYSTEM_PROMPT.split('\n').find((l) =>
      l.startsWith('- 環境音（features.ambientSound）は、画像が見えている間だけ'),
    );
    for (const text of [
      '動画や声が無くて静かな作品に提案し、頼まれるか「はい」をもらってから付ける',
      '動画・声が流れている間は自動で小さくなる',
      '付けるときは ui.sound も top か bottom にして',
      '2 つは重ねられず、人のにぎわい・曲名のある曲・歌・流行の曲・店の曲は流せない',
      'オルゴール（musicbox。誕生日・記念日・思い出・赤ちゃんや子ども向け）・お祭りの太鼓（matsuri。夏祭り・縁日・和の催し）・冬の鈴（sleigh。クリスマス・冬のセール）',
      '体験画面のプレビューでは画面を 1 回押すと鳴る',
    ]) {
      expect(line).toContain(text);
    }
    // ambient-music.md の R7。曲を足したので、音楽を流せないとは言わない
    expect(SYSTEM_PROMPT).not.toMatch(/音楽・BGM(・音声ファイル)?は流せない/);
    expect(ambientSound.description).toContain('曲名のある曲・歌・音声ファイルは流せない');
  });

  it('見つけたときの光を、2 つの経路のどちらにも同じ説明で、プロンプトには勧めどきとできないことを伝える（image-tracking-found-light.md の R8）', () => {
    const { features } = schema.properties as unknown as {
      features: { properties: { foundLight: { enum: string[]; description: string } } };
    };
    const { foundLight } = features.properties;
    expect(foundLight.enum).toEqual([...FOUND_LIGHTS]);
    expect(foundLight.description).toContain('省くと前の値が残る（消すときは none を書く）');
    expect(ImageTrackingInput.shape.features.shape.foundLight.description).toBe(
      foundLight.description,
    );
    const line = SYSTEM_PROMPT.split('\n').find((l) =>
      l.startsWith('- 見つけたときの光（features.foundLight）は'),
    );
    for (const text of [
      '頼まれるか「はい」をもらってから付ける',
      '部品が出るのが 0.7 秒遅くなる',
      '色・速さ・太さは選べない',
      '省くと前の光が残り、消すときは none を書く',
    ]) {
      expect(line).toContain(text);
    }
    expect(SYSTEM_PROMPT).toContain('タップの演出・見つけたときの光）を伝え');
  });

  it('手に取って見る設定を、2 つの経路のどちらにも同じ説明で、プロンプトには勧めどきを伝える（part-pick-up.md の R11）', () => {
    const { features } = schema.properties as unknown as {
      features: {
        properties: { pickUp: { type: string; description: string } };
        required: string[];
      };
    };
    const { pickUp } = features.properties;
    expect(pickUp.type).toBe('boolean');
    expect(pickUp.description).toContain('省くと前の値が残るので、やめるときは false を書く');
    expect(features.required).toEqual(['fireworks', 'ambient']);
    expect(ImageTrackingInput.shape.features.shape.pickUp.description).toBe(pickUp.description);
    const line = SYSTEM_PROMPT.split('\n').find((l) =>
      l.startsWith('- 押した物を手に取って見られるようにできる'),
    );
    expect(line).toContain('商品・作品・記念の品・写真');
    expect(line).toContain('説明のある物は、押すと説明が出る');
    expect(line).toContain('省くと前の値が残り、やめるときは false を書く');
    // 大きくして見る（part-pick-up-zoom.md の R9）
    expect(line).toContain('2 本の指（PC はホイール）で 4 倍まで大きくできる');
    expect(line).toContain('いつも付いていて、選ぶ設定は無い');
    expect(line).toContain('前に書き出したページには、書き出し直すまで付かない');
    expect(pickUp.description).toContain('2 本の指で大きくでき');
  });

  it('プロンプトで、PC の画面でも試してもらうか、来てもらうかを聞かせる（lp-target-on-pc.md の R7）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.includes('target.showOnPc'));
    expect(line).toContain('「かざす画像を出す」のボタン');
    expect(line).toContain('来店・来場');
    expect(line).toContain('チャット画面のプレビューには出ない');
    expect(line).toContain('認識しにくいことがある');
    expect(line).toContain('省くと前の値が残るので、やめるときは false を書く');
  });

  it('プロンプトで、新しい部品の頼み方と、音を重ねない組み方を伝える（決定 69）', () => {
    expect(SYSTEM_PROMPT).toContain('ページ送りの画像は purpose: "lp" のカードで 1 枚ずつ頼む');
    expect(SYSTEM_PROMPT).toContain(
      'ナレーションを動画や声のあるキャラクターと一緒に置くときは、音が同時に流れないよう',
    );
    expect(SYSTEM_PROMPT).toContain('ページ送り・ナレーション');
    expect(SYSTEM_PROMPT).toContain(
      '付けた delay・orbit・features.tap は、消すとき以外は毎回書く（省くと消える）',
    );
    // 種類を 360 度へ変えるときに使わなくなるもの（R2）
    expect(SYSTEM_PROMPT).toContain(
      '画像の部品・ページ送り・ナレーション・タップの演出・見つけたときの光）',
    );
  });
});

describe('prompt の画像トラッキング', () => {
  it('種類はヒアリングから決め、両方のプリセットから提案させる（R1）', () => {
    expect(SYSTEM_PROMPT).toContain('ユーザーに「AR の種類はどれにしますか」とは聞きません');
    expect(SYSTEM_PROMPT).toContain(
      '360 度と画像トラッキングの両方の中から 1〜3 個、合う理由を添えて選択肢で提案する',
    );
    expect(SYSTEM_PROMPT).toContain(imageTrackingPresetGuide());
    expect(SYSTEM_PROMPT).toContain(
      '何に使うか（例: 貼るポスターがある・商品のパッケージに載せたい・周りを見回してほしい）',
    );
  });

  it('最初にかざす画像を頼み、素材は用途のカードで頼ませる（R4・R5・R8）', () => {
    expect(SYSTEM_PROMPT).toContain(
      '最初に ask_user を image: true・purpose: "target" で呼び、かざす画像を頼む',
    );
    expect(SYSTEM_PROMPT).toContain(
      '別の画像にするか、このまま使ってスマホで確かめるかを選択肢で聞く',
    );
    expect(SYSTEM_PROMPT).toContain(
      '動画（動画の部品・グリーンバックで撮ったキャラクター）は purpose: "video"、声は purpose: "audio"',
    );
  });

  it('URL を作らせない（R7）', () => {
    expect(SYSTEM_PROMPT).toContain(
      'URL を作ったり、推し量ったり、書き換えたりしない。https:// で始まるものだけで、合わせて 3 個まで',
    );
  });

  it('種類を変えるときは、引き継ぐもの・使わなくなるものを伝えて確認させる（R2）', () => {
    expect(SYSTEM_PROMPT).toContain(
      '引き継ぐもの（タイトル・説明文・LP・3D の形の形と色とラベルと押すと出る説明・周囲の演出・花火・手に取って見る・押したときの音・環境音）と、使わなくなるもの',
    );
    expect(SYSTEM_PROMPT).toContain(
      'ask_user で確認を取ってから、新しい種類のツールで書き出す（引き継ぐものも、前の種類の設定からは自動で入らないので、すべて書く。花火の色があったら features.fireworkColors に同じ色、手に取って見るが ON だったら features.pickUp に true、押したときの音があったら features.tapSound に、環境音があったら features.ambientSound に同じ値を書く）',
    );
  });
});

describe('prompt の LP と画像', () => {
  it('自動で見回す設定を勧める場面と、効かないときを伝える（ar360-auto-look.md の R7）', () => {
    for (const text of [
      '- 自動で見回す（features.autoLook）: true にすると、6 秒触らないでいるときに景色がゆっくり右へ回り',
      '店頭の画面・展示・ショールーム・サイトに埋め込む体験（PC で見てもらう体験）のときに提案する',
      'スマホを傾けて見る体験では動かない',
      '見つけるゲームとは一緒に使えない（見つけるゲームが ON の間は効かない）。回る速さ・向き・始まるまでの時間は選べない',
    ]) {
      expect(SYSTEM_PROMPT).toContain(text);
    }
  });

  it('物をつなぐ線を勧める場面と、選べないことを伝える（ar360-link-line.md の R11）', () => {
    for (const text of [
      '- 物をつなぐ線（features.linkLine）: true にすると、置いた物が objects の順に、流れる点の線でつながる。',
      '会社の歩み・年表・観光の道順・路線・手順・星座・旅の思い出',
      '見つけた物から順につながり、全部見つけると 1 本になる',
      '周りを回る物（orbit）とはずれ（decoy）は飛ばす',
      '線の太さ・色（物の色から自動で決まる）・まっすぐな線・つなぐ組み合わせ・最後と 1 つ目をつないだ輪は選べない',
      '画像トラッキングでは使えない',
    ]) {
      expect(SYSTEM_PROMPT).toContain(text);
    }
  });

  it('押したときの音を付ける場面と、できないことを伝える（ar360-tap-sound.md の R9）', () => {
    for (const text of [
      '- 押したときの音（features.tapSound）: 物を押すと、その物の方向から音が 1 回鳴る。',
      '太鼓（drum。祭り・和の体験）',
      '高さは置いた順に 5 段階で自動で変わり（太鼓は同じ高さ）',
      '物ごとに別の音・音の大きさ・音声ファイル（録音した声や曲）は選べない',
      '「押したときの音を聞いて選ぶ」で 1 つずつ聞いて選べるが、3D ビューでは鳴らない',
      '押したときの演出・登場のしかた・自動で見回す・置いた物をつなぐ線・LP の後ろでゆっくり回す景色・360 度だけの体験中の画面',
    ]) {
      expect(SYSTEM_PROMPT).toContain(text);
    }
  });

  it('押したときの演出を出す場面と、できないことを伝える（ar360-tap-burst.md の R9）', () => {
    expect(SYSTEM_PROMPT).toContain(
      '- 押したときの演出（features.tap）: オブジェクトを押すと、その物から紙吹雪（confetti）・きらめき（sparkle）・ハート（hearts）・星（stars）・桜の花びら（petals。花見・入学・卒業・和の催し）・音符（notes。ライブ・音楽教室・楽器店。押したときの音も合うが、頼まれなければ付けずに、付けられると伝える）が弾ける。見つけるゲームでは、見つめて・近づいて見つけたときにも出る。お祝い・子ども向け・推し活・バレンタインなど、触って楽しませたい体験のときに提案する。色は自動で決まり（紙吹雪は全部の物の色と白、桜の花びらはいつも桜色、ほかは押した物の色）、色・量・長さは選べない。何も無い所を押したときには出せない（空を押して上がる花火はある）',
    );
  });

  it('画像トラッキングのタップの演出の種類と、合う場面を伝える（tap-hearts-stars.md の R6）', () => {
    expect(SYSTEM_PROMPT).toContain(
      '- タップの演出（features.tap）は、押すと画像の上から紙吹雪（confetti）・きらめき（sparkle）・ハート（hearts）・星（stars）のどれか 1 つが降る。お祝いや、押して楽しむ体験のときに提案する。推し活・バレンタイン・ウェディングにはハート、表彰・七夕・クリスマスには星が合う。きらめきは光を足して描くので、白っぽい紙面では見えにくい。ほかの粒も色のまま降るので、かざす画像が白っぽければ白や淡い色を、黒っぽければ黒や濃い色を避ける。粒の量・大きさは選べない',
    );
    expect(JSON.stringify(TOOLS)).toContain(
      'sparkle（きらめき）/ hearts（ハート）/ stars（星）。none 以外では',
    );
  });

  it('LP は部品を並べて組み、画像が要るときは画像のカードで頼ませる', () => {
    expect(SYSTEM_PROMPT).toContain(
      'LP は部品（画像・ロゴ・見出し・文・箇条書き・開始ボタン・操作説明・余白・注意書き・区切り線・共有ボタン・よくある質問・開催概要・流れ・写真の並び・カウントダウン・お知らせの枠・紹介の一覧・数字・見比べる写真・お客様の声・ロゴの並び・予定表）を好きな順に並べて組みます',
    );
    // 開催概要を出す場面と、書いてよいこと（lp-overview.md の R5）
    expect(SYSTEM_PROMPT).toContain(
      'LP の「開催概要」（overview）は、期間・場所・参加費などを、左に項目、右に内容を並べた表で見せる',
    );
    expect(SYSTEM_PROMPT).toContain(
      '期間・時間・場所・参加費・景品・主催・問い合わせ先などの事実は、ユーザーが話したことだけを書き、作らない。分からない項目は行を作らず',
    );
    expect(SYSTEM_PROMPT).toContain(
      '期間・場所・時間のうち 2 つ以上を話したら、箇条書きや文に書く代わりに提案する（3 行までなら開始ボタンの前、4 行以上なら後に置く）',
    );
    expect(SYSTEM_PROMPT).toContain(
      '開催概要に書いたことは、注意書き・よくある質問・文に重ねて書かない',
    );
    expect(SYSTEM_PROMPT).toContain('押して開くリンクや地図にはできない');
    expect(SYSTEM_PROMPT).toContain('期間が過ぎても表示は自動では変わらない');
    // 写真の並びを出す場面と、書いてよいこと（lp-photos.md の R5）
    const photos = SYSTEM_PROMPT.split('\n').find((l) => l.startsWith('- LP の「写真の並び」'));
    expect(photos).toContain('写真が 2 枚以上あるとき');
    expect(photos).toContain('画像の部品を縦に並べる代わりに提案する');
    expect(photos).toContain('開始ボタンの後に置く（場所の希望があれば従う）');
    expect(photos).toContain('正方形に切って見せる');
    expect(photos).toContain('purpose: "lp" のカードで 1 枚ずつ頼む');
    expect(photos).toContain('届いていない写真の枠は作らない');
    expect(photos).toContain('写っている物はあなたには見えない');
    expect(photos).toContain('押して大きく見る・自動で送る・リンクを付けることはできない');
    // カウントダウンを出す場面と、日時の決まり（lp-countdown.md の R6）
    const countdown = SYSTEM_PROMPT.split('\n').find((l) =>
      l.startsWith('- LP の「カウントダウン」'),
    );
    expect(countdown).toContain('開始ボタンの前に置く提案をしてよい');
    expect(countdown).toContain('日時はユーザーが話したものだけを使い、作らない');
    expect(countdown).toContain('時刻を話していなければ、始まる時刻・終わる時刻を ask_user で聞く');
    expect(countdown).toContain('過ぎても AR は遊べる（期間の外で始められなくすることはできない）');
    for (const tool of TOOLS.slice(1)) {
      const schema = JSON.stringify(tool);
      expect(schema).toContain('"countdown"');
      expect(schema).toContain('at は日本時間の 2026-12-31T18:00 の形');
    }
    // 流れを出す場面と、書いてよいこと（lp-steps.md の R5）
    expect(SYSTEM_PROMPT).toContain(
      '順番のある案内を 2 段階以上話したら、箇条書きや文に書く代わりに、開始ボタンの後に置く提案をする（場所の希望があれば従う）',
    );
    expect(SYSTEM_PROMPT).toContain('手順はユーザーが話したことだけを書き、足りない手順を作らない');
    expect(SYSTEM_PROMPT).toContain(
      'AR の操作（許可・見回し方・かざし方）は操作説明（howTo）に任せ、流れに書かない',
    );
    expect(SYSTEM_PROMPT).toContain('流れに書いたことは、ほかの部品に重ねて書かない');
    expect(SYSTEM_PROMPT).toContain('手順を押して進めたり、済みの印を付けたりはできない');
    // 流れの絵（lp-step-icons.md の R6）
    expect(SYSTEM_PROMPT).toContain(
      '手順の内容に合う絵（icon）があれば付ける（絵で分かる案内になる。合う絵が無い手順には付けない。付けるなら、できるだけすべての手順に付ける）。一度絵を付けたら、書き出し直すときはすべての手順に icon を書く（変える依頼が無ければ前の絵、絵の無い手順は none）。用意した絵のほかの絵・絵文字・アップロードした画像は、手順に付けられない',
    );
    // 共有ボタンを出す場面と、できないこと（lp-share-button.md の R6）
    expect(SYSTEM_PROMPT).toContain(
      'LP の共有ボタン（share）は、押すとスマホの共有シートが開き、AR ページの URL を友だちに送れる。口コミや SNS で広めたい体験・キャンペーン・お祝いのときに、開始ボタンの後に置く提案をしてよい（文言の例: 友だちに教える）。送り先のサービス（LINE・X など）を決めたボタンにすること・送る文を決めること・共有された数を数えることはできない',
    );
    // クリアのカードにも出ること（find-game-clear-share.md の R8）
    expect(SYSTEM_PROMPT).toContain(
      '360 度の見つけるゲームでクリアのメッセージ（features.completion）もあれば、全部見つけたときのカードにも同じ文言のボタンが出る（遊び終えた人がその場で送れる。カードだけに出すこと・カードだけ消すことはできない。前に書き出したページには、書き出し直すまで付かない）',
    );
    // 模様を敷く場面と、できないこと（lp-pattern.md の R7）
    expect(SYSTEM_PROMPT).toContain(
      'LP の背景の模様（lp.pattern）は、単色・グラデーションの背景に、うすい模様を敷く。360 度・画像トラッキングのどちらでも使える',
    );
    expect(SYSTEM_PROMPT).toContain(
      'dots（水玉）・stripes（しま）・check（市松）・waves（青海波）・asanoha（麻の葉）・stars（星）・hearts（ハート）・confetti（紙吹雪）。やめるときは none を書く',
    );
    expect(SYSTEM_PROMPT).toContain(
      '模様の色はボタンの色で決まり、色・濃さ・大きさ・向きは選べない。画像・ぼかし・ゆっくり回す景色の背景では出ない',
    );
    // 開始ボタンの動きを勧める場面と、できないこと（lp-button-motion.md の R7）
    expect(SYSTEM_PROMPT).toContain(
      'LP の開始ボタンの動き（lp.buttonMotion）は、ボタンの周りに輪が広がる（ripple）か、ボタンの上を光が横切る（shine）動きをくり返し、押す所に目を向ける。360 度・画像トラッキングのどちらでも使える',
    );
    expect(SYSTEM_PROMPT).toContain(
      'LP の部品が多く開始ボタンが目立たないとき・店頭やイベントですぐ始めてほしいときに勧める（にぎやか・お祝い・子ども向けは ripple、上品・商品紹介は shine。静かな展示や、動きを望まないときは none）',
    );
    expect(SYSTEM_PROMPT).toContain(
      '速さ・色・大きさは選べず、ボタンそのものを揺らす・弾ませること、共有ボタンなどほかのボタンを動かすことはできない',
    );
    // 見出しの飾りを勧める場面と、できないこと（lp-heading-mark.md の R7）
    expect(SYSTEM_PROMPT).toContain(
      'キャンペーン・お店の宣伝・子ども向けは marker、上品・展示・会社の案内は underline、にぎやかなイベント・お祝い・セールは rays。すっきりした見た目を求められたら付けない',
    );
    expect(SYSTEM_PROMPT).toContain('9 文字を超える見出しでは marker か underline にする');
    expect(SYSTEM_PROMPT).toContain('色・太さ・長さや、見出しごとの飾りは選べない');
    // よくある質問を出す場面と、書いてよいこと（lp-faq.md の R5）
    expect(SYSTEM_PROMPT).toContain(
      'LP の部品の現れ方（lp.entrance）は、ページを開いたときに文と部品が上から順に現れる動き。360 度・画像トラッキングのどちらでも使える',
    );
    expect(SYSTEM_PROMPT).toContain(
      '新しく作る LP には、雰囲気に合わせて付ける（落ち着いた・上品な体験は fade、にぎやか・お祝い・子ども向けは rise。ユーザーが動きを望まなければ none）',
    );
    expect(SYSTEM_PROMPT).toContain(
      'LP の「よくある質問」（faq）は、質問だけが並び、押すと答えが開く。',
    );
    expect(SYSTEM_PROMPT).toContain(
      '対応機種などの事実は、ユーザーが話したことだけを書き、作らない（答えが要るものは ask_user で聞く）',
    );
    expect(SYSTEM_PROMPT).toContain(
      'カメラの映像や個人情報の扱い（保存・送信・利用の目的）は、答えを作らずにユーザーに聞く',
    );
    expect(SYSTEM_PROMPT).not.toContain('保存も送信もしない');
    expect(SYSTEM_PROMPT).toContain(
      '店頭・イベント・キャンペーンなど、初めての人が開いて迷いやすい場面で、開始ボタンの後に置く提案をしてよい',
    );
    expect(SYSTEM_PROMPT).toContain(
      '「アプリは要らず、スマホのブラウザで体験できる」は、聞かずに提案してよい',
    );
    expect(SYSTEM_PROMPT).toContain(
      'LP に画像・ロゴ・LP の背景の画像を使うときは、ask_user を image: true・purpose: "lp" で呼んで画像のアップロードのカードを出す',
    );
  });

  it('ロゴが届いたら、ロゴの色の配色を見本つきで提案させる（image-colors.md の R5・R6）', () => {
    for (const rule of [
      '推し量らず、色を聞くか、もう一度送ってもらう',
      // 会社の色で塗られたロゴ（赤地に白抜き）と、白地のロゴの両方で、会社の色がロゴの色になる
      'はっきりした色（白・黒・灰色でない色）をロゴの色とみる（割合の大きい順。まわりの色も含む）',
      'LP をまだ書き出していないなら、LP の配色を決めるときにロゴの色を使う（ユーザーが色を話していれば、その色のまま）',
      'ロゴの色を使った配色 2〜3 個と「いまの色のまま」の選択肢',
      // 例・前に作った AR から始めた会話の「お任せ」は、いまの色を残す意味
      '答えの前に色を変えない（前に「お任せ」と言われていても）',
      'ユーザーが言葉・見本の選択肢・編集画面のどれかで決めていれば、聞かずにそのままにする',
      // 赤地のロゴで、背景もボタンも赤にしない
      '開始ボタンは、背景と明るさの違う色にする',
      '編集画面の「背景を透明にする」で地を消せることを伝える',
      'ロゴでない写真やかざす画像では、色のことは聞かず',
    ]) {
      expect(SYSTEM_PROMPT).toContain(rule);
    }
  });

  it('360 度背景の写真を頼むときは、背景の用途のカードで頼ませる', () => {
    expect(SYSTEM_PROMPT).toContain(
      '360 度背景にする写真（360 度カメラで撮った写真など）を頼むときは、ask_user を image: true・purpose: "background" で呼ぶ。回答で横:縦が 2:1 と伝えられたら、聞き直さずにそのまま背景に使ってよい。2:1 でないと伝えられたら、ゆがむことを伝えて使うかを確かめ、同意を得るまで set_ar_config で使わない',
    );
  });

  it('背景の正面の向きは頼まれたときだけ変え、見えない画像の中身を推測させない（background-front.md の R6）', () => {
    expect(SYSTEM_PROMPT).toContain(
      '画像はあなたには見えないので、何がどちらに写っているかを推測で答えない',
    );
    expect(SYSTEM_PROMPT).toContain(
      '右は 90、左は -90、後ろは 180 を、いまの turn に足す。足して 180 を超えたら 360 を引き、-180 より小さければ 360 を足す',
    );
    expect(SYSTEM_PROMPT).toContain('3D の編集画面の「背景」の「正面の向きを変える」');
    expect(SYSTEM_PROMPT).toContain('画像の中央に戻すときは 0 を書く');
    // 「向きは変えられない」が残ると、頼まれても断る
    expect(SYSTEM_PROMPT).toContain(
      '景色の画像そのもの（色・明るさ・写っている物）は変えられず（正面にする向きだけは background.turn で変えられる）',
    );
  });

  it('チャット欄から送られた画像は用途を確認させる', () => {
    expect(SYSTEM_PROMPT).toContain(
      'チャット欄の「画像を添付」から画像が届いたら、先に ask_user で用途（360 度背景にするか・LP に使うか・押すと出る説明の写真にするか・使わないか）を確認する',
    );
  });

  it('できないことは理由を一言伝え、近い案を選択肢で出させる（謝って終わりにしない）', () => {
    expect(SYSTEM_PROMPT).toContain(
      'このツールでできないことを頼まれたら、できない理由を一言で伝え、いまある部品でいちばん近い形を 1〜2 案、ask_user の選択肢で出す。謝るだけで終わりにしない',
    );
  });
});

describe('parseQuestion', () => {
  const input = {
    text: '時間帯は？',
    options: [{ label: '夜', value: 'night' }],
    multiple: false,
    allowText: true,
  };

  it('ツールの入力を質問にする', () => {
    expect(parseQuestion('toolu_1', input)).toEqual({ id: 'toolu_1', ...input, image: false });
    expect(parseQuestion('toolu_1', { ...input, image: false })?.image).toBe(false);
  });

  it('値の重なる選択肢は受け付けない（まとめた質問の中も）', () => {
    const options = [
      { label: '桜並木：昼', value: 'sakura-day' },
      { label: '桜並木：春', value: 'sakura-day' },
    ];
    expect(parseQuestion('t', { ...input, options })).toBeNull();
    const part = { ...input, label: '用途' };
    const bundle = { text: '教えてください', options: [], multiple: false, allowText: false };
    const other = { ...part, label: '雰囲気' };
    expect(parseQuestion('t', { ...bundle, questions: [part, other] })).not.toBeNull();
    expect(parseQuestion('t', { ...bundle, questions: [part, { ...other, options }] })).toBeNull();
  });

  it('選択肢の見本の色は 1〜5 色の #RRGGBB だけを受け付ける（color-choice-samples.md の R6）', () => {
    const colored = (colors: unknown) =>
      parseQuestion('t', { ...input, options: [{ label: '紺', value: 'navy', colors }] });
    const six = ['#14213D', '#FFFFFF', '#FCA311', '#000000', '#e6eaf2', '#123456'];
    expect(colored(six.slice(0, 1))?.options).toEqual([
      { label: '紺', value: 'navy', colors: ['#14213D'] },
    ]);
    expect(colored(six.slice(0, 5))?.options[0]?.colors).toEqual(six.slice(0, 5));
    expect(colored(six)).toBeNull();
    expect(colored([])).toBeNull();
    expect(colored(['navy'])).toBeNull();
    expect(colored(['#FFF'])).toBeNull();
    const mixed = [
      { label: '紺', value: 'navy', colors: ['#14213D'] },
      { label: '桃', value: 'pink', colors: ['pink'] },
    ];
    expect(parseQuestion('t', { ...input, options: mixed })).toBeNull();
    expect(BAD_QUESTION).toContain('colors は #RRGGBB を 1〜5 色');
  });

  it('形の見本が付く質問は、文や選択肢に形の値があれば受け付けない（shape-choice-samples.md の R2）', () => {
    const ask = (text: string, label: string, value = 'shape-star') =>
      parseQuestion('q', {
        text,
        options: [{ label, value }],
        multiple: false,
        allowText: true,
      });
    expect(ask('どの形にしますか', '星')).toMatchObject({ options: [{ label: '星' }] });
    expect(ask('どの形にしますか', '星（shape-star）')).toBeNull();
    expect(ask('shape-star でよいですか', '星')).toBeNull();
    // 形の見本が付かない質問は、いままでどおり受け付ける
    expect(ask('どれですか', 'shape-star', 'any')).toMatchObject({ text: 'どれですか' });
  });

  it('演出の見本が付く質問は、文や選択肢に演出の値がある・複数選べるなら受け付けない（ambient-choice-samples.md の R2）', () => {
    const ask = (text: string, label: string, value = 'particle-snow', multiple = false) =>
      parseQuestion('q', { text, options: [{ label, value }], multiple, allowText: true });
    expect(ask('どの演出にしますか', '雪')).toMatchObject({ options: [{ label: '雪' }] });
    expect(ask('どの演出にしますか', '雪（particle-snow）')).toBeNull();
    expect(ask('particle-snow でよいですか', '雪')).toBeNull();
    expect(ask('どの演出にしますか', '雪', 'particle-snow', true)).toBeNull();
    // 演出の見本が付かない質問は、いままでどおり受け付ける
    expect(ask('どれですか', 'particle-snow', 'any')).toMatchObject({ text: 'どれですか' });
    expect(ask('欲しい機能は', '雪', 'snow', true)).toMatchObject({ multiple: true });
    expect(ask('どれですか', '霧', 'particle-fog', true)).toMatchObject({ multiple: true });
  });

  it('季節・行事の見本が付く質問は、値が文にある・複数選べる・色が付いている・種類が混ざるなら受け付けない（season-choice-samples.md の R2）', () => {
    const ask = (text: string, label: string, value = 'season-christmas', more = {}) =>
      parseQuestion('q', {
        text,
        options: [{ label, value }],
        multiple: false,
        allowText: true,
        ...more,
      });
    expect(ask('どれにしますか', 'クリスマス')).toMatchObject({ text: 'どれにしますか' });
    expect(ask('どれにしますか', 'クリスマス', 'partseason-christmas')).not.toBeNull();
    expect(ask('どれにしますか', 'クリスマス（season-christmas）')).toBeNull();
    expect(ask('どれにしますか', 'クリスマス（#C81E3A の赤）')).toBeNull();
    expect(ask('partseason-snow でよいですか', '雪', 'partseason-snow')).toBeNull();
    expect(ask('どれにしますか', '雪', 'season-snow', { multiple: true })).toBeNull();
    const snow = { label: '雪', value: 'season-snow' };
    const options = (...list: object[]) => ({ options: list });
    expect(ask('どれにしますか', '', '', options({ ...snow, colors: ['#FFFFFF'] }))).toBeNull();
    expect(
      ask('どれにしますか', '', '', options(snow, { label: '紅葉', value: 'partseason-autumn' })),
    ).toBeNull();
    // 見本が付かない質問は、いままでどおり受け付ける
    expect(ask('どれですか', 'season-snow', 'any')).not.toBeNull();
    expect(ask('どれですか', '月', 'season-moon', { multiple: true })).not.toBeNull();
  });

  it('模様の見本が付く質問は、文や選択肢に模様の値がある・複数選べる・色が付いているなら受け付けない（pattern-choice-samples.md の R2）', () => {
    const ask = (text: string, label: string, value = 'pattern-waves', multiple = false) =>
      parseQuestion('q', { text, options: [{ label, value }], multiple, allowText: true });
    expect(ask('どの模様にしますか', '青海波')).toMatchObject({ options: [{ label: '青海波' }] });
    expect(ask('どの模様にしますか', '青海波（pattern-waves）')).toBeNull();
    expect(ask('pattern-waves でよいですか', '青海波')).toBeNull();
    expect(ask('どの模様にしますか', '青海波', 'pattern-waves', true)).toBeNull();
    const colored = { label: '青海波', value: 'pattern-waves', colors: ['#1D4F8C'] };
    expect(
      parseQuestion('q', {
        text: 'どの模様にしますか',
        options: [colored],
        multiple: false,
        allowText: true,
      }),
    ).toBeNull();
    const none = { label: 'おまかせ（pattern-none）', value: 'any' };
    expect(
      parseQuestion('q', {
        text: 'どの模様にしますか',
        options: [{ label: '青海波', value: 'pattern-waves' }, none],
        multiple: false,
        allowText: true,
      }),
    ).toBeNull();
    // 模様の見本が付かない質問は、いままでどおり受け付ける
    expect(ask('どれですか', 'pattern-waves', 'any')).toMatchObject({ text: 'どれですか' });
    expect(ask('どれですか', 'なし', 'pattern-none', true)).toMatchObject({ multiple: true });
  });

  it('枠の見本が付く質問は、文や選択肢に枠の値がある・複数選べる・色が付いているなら受け付けない（photo-frame-choice-samples.md の R2）', () => {
    const ask = (text: string, label: string, value = 'frame-sakura', multiple = false) =>
      parseQuestion('q', { text, options: [{ label, value }], multiple, allowText: true });
    expect(ask('どの枠にしますか', '桜のふち')).toMatchObject({ options: [{ label: '桜のふち' }] });
    expect(ask('どの枠にしますか', '桜のふち（frame-sakura）')).toBeNull();
    expect(ask('frame-sakura でよいですか', '桜のふち')).toBeNull();
    expect(ask('どの枠にしますか', '桜のふち', 'frame-sakura', true)).toBeNull();
    const colored = { label: '桜のふち', value: 'frame-sakura', colors: ['#1D4F8C'] };
    expect(
      parseQuestion('q', {
        text: 'どの枠にしますか',
        options: [colored],
        multiple: false,
        allowText: true,
      }),
    ).toBeNull();
    const none = { label: 'おまかせ（frame-none）', value: 'any' };
    expect(
      parseQuestion('q', {
        text: 'どの枠にしますか',
        options: [{ label: '桜のふち', value: 'frame-sakura' }, none],
        multiple: false,
        allowText: true,
      }),
    ).toBeNull();
    // 枠の見本が付かない質問は、いままでどおり受け付ける
    expect(ask('どれですか', 'frame-sakura', 'any')).toMatchObject({ text: 'どれですか' });
    expect(ask('どれですか', 'なし', 'frame-none', true)).toMatchObject({ multiple: true });
  });

  it('並べ方の見本が付く質問は、文や選択肢に型の値がある・複数選べる・色が付いているなら受け付けない（layout-choice-samples.md の R2）', () => {
    const ask = (
      text: string,
      option: { label: string; value?: string; colors?: string[] },
      multiple = false,
    ) =>
      parseQuestion('q', {
        text,
        options: [{ value: 'layout-ring', ...option }],
        multiple,
        allowText: true,
      });
    expect(ask('どう並べますか', { label: '一周' })).toMatchObject({
      options: [{ label: '一周' }],
    });
    expect(ask('どう並べますか', { label: '一周（layout-ring）' })).toBeNull();
    expect(ask('layout-ring でよいですか', { label: '一周' })).toBeNull();
    expect(ask('どう並べますか', { label: '一周' }, true)).toBeNull();
    expect(ask('どう並べますか', { label: '一周', colors: ['#1D4F8C'] })).toBeNull();
    // 見本の無い選択肢が混ざっていても、質問の全体で見る
    const mixed = (other: { label: string; value: string; colors?: string[] }, multiple = false) =>
      parseQuestion('q', {
        text: 'どう並べますか',
        options: [{ label: '一周', value: 'layout-ring' }, other],
        multiple,
        allowText: true,
      });
    expect(mixed({ label: 'layout-ring 以外', value: 'any' })).toBeNull();
    expect(mixed({ label: '手で置く', value: 'layout-manual' }, true)).toBeNull();
    expect(mixed({ label: '青で', value: 'any', colors: ['#1D4F8C'] })).not.toBeNull();
    // 並べ方の見本が付かない質問は、いままでどおり受け付ける
    expect(ask('どれですか', { label: 'layout-ring', value: 'any' })).not.toBeNull();
    expect(ask('どれですか', { label: '手で置く', value: 'layout-manual' }, true)).toMatchObject({
      multiple: true,
    });
  });

  it('揺れ方の見本が付く質問は、文や選択肢に揺れ方の値がある・複数選べる・色が付いているなら受け付けない（motion-choice-samples.md の R2）', () => {
    const ask = (
      text: string,
      option: { label: string; value?: string; colors?: string[] },
      multiple = false,
    ) =>
      parseQuestion('q', {
        text,
        options: [
          { value: 'motion-bounce', ...option },
          { label: 'おまかせ', value: 'any' },
        ],
        multiple,
        allowText: true,
      });
    expect(ask('どう動かしますか', { label: '弾む' })).toMatchObject({
      options: [{ label: '弾む', value: 'motion-bounce' }, { label: 'おまかせ' }],
    });
    expect(ask('どう動かしますか', { label: '弾む（motion-bounce）' })).toBeNull();
    expect(ask('motion-bounce でよいですか', { label: '弾む' })).toBeNull();
    // 見本の無い選択肢の文に書かれていても断る
    expect(
      parseQuestion('q', {
        text: 'どう動かしますか',
        options: [
          { label: '弾む', value: 'motion-bounce' },
          { label: 'おまかせ（motion-sway など）', value: 'any' },
        ],
        multiple: false,
        allowText: true,
      }),
    ).toBeNull();
    expect(ask('どう動かしますか', { label: '弾む' }, true)).toBeNull();
    expect(ask('どう動かしますか', { label: '弾む', colors: ['#1D4F8C'] })).toBeNull();
    // 揺れ方の見本が付かない質問は、いままでどおり受け付ける
    expect(ask('motion-bounce', { label: 'はい', value: 'yes' })).not.toBeNull();
    expect(ask('どれですか', { label: '回る', value: 'motion-spin' }, true)).toMatchObject({
      multiple: true,
    });
  });

  it.each(['entrance-drop', 'appear-drop'])(
    '登場の見本（%s）が付く質問は、文や選択肢に値がある・複数選べる・色が付いているなら受け付けない（entrance-choice-samples.md の R3）',
    (value) => {
      const ask = (
        text: string,
        label: string,
        { multiple = false, any = 'おまかせ', ...rest }: Record<string, unknown> = {},
      ) =>
        parseQuestion('q', {
          text,
          options: [
            { value, label, ...rest },
            { label: any, value: 'any' },
          ],
          multiple,
          allowText: true,
        });
      expect(ask('どう登場させますか', '降ってくる')).toMatchObject({
        options: [{ label: '降ってくる', value }, { label: 'おまかせ' }],
      });
      expect(ask('どう登場させますか', `降ってくる（${value}）`)).toBeNull();
      expect(ask(`${value} でよいですか`, '降ってくる')).toBeNull();
      // 見本の無い選択肢の文に、もう一方の種類の前置きが書かれていても断る
      expect(ask('どう登場させますか', '降ってくる', { any: 'おまかせ（appear-pop）' })).toBeNull();
      expect(ask('どう登場させますか', '降ってくる', { any: '（entrance-pop）' })).toBeNull();
      expect(ask('どう登場させますか', '降ってくる', { multiple: true })).toBeNull();
      expect(ask('どう登場させますか', '降ってくる', { colors: ['#1D4F8C'] })).toBeNull();
      // 登場の見本が付かない質問は、いままでどおり受け付ける
      expect(ask(value, 'はい', { value: 'entrance-fade', multiple: true })).not.toBeNull();
    },
  );

  it('聞いて選ぶ質問は、文や選択肢に音の値がある・複数選べる・色が付いているなら受け付けない（sound-choice-samples.md の R4）', () => {
    const ask = (
      text: string,
      option: { label: string; value?: string; colors?: string[] },
      multiple = false,
    ) =>
      parseQuestion('q', {
        text,
        options: [{ value: 'sound-waves', ...option }],
        multiple,
        allowText: true,
      });
    expect(ask('どの音にしますか', { label: '波' })).toMatchObject({ options: [{ label: '波' }] });
    expect(ask('どの音にしますか', { label: '波（sound-waves）' })).toBeNull();
    expect(ask('sound-waves でよいですか', { label: '波' })).toBeNull();
    expect(ask('どの音にしますか', { label: '波' }, true)).toBeNull();
    expect(ask('どの音にしますか', { label: '波', colors: ['#1D4F8C'] })).toBeNull();
    // 聞いて選ぶ選択肢の無い質問は、いままでどおり受け付ける
    expect(ask('どれですか', { label: 'sound-waves', value: 'any' })).not.toBeNull();
    expect(ask('どれですか', { label: 'なし', value: 'sound-none' }, true)).toMatchObject({
      multiple: true,
    });
  });

  it('LP の部品の見本が付く質問は、文や選択肢に部品の値がある・色が付いているなら受け付けない。いくつか選べてよい（lp-part-choice-samples.md の R2）', () => {
    const ask = (
      text: string,
      option: { label: string; value?: string; colors?: string[] },
      multiple = false,
    ) =>
      parseQuestion('q', {
        text,
        options: [{ value: 'lpblock-steps', ...option }],
        multiple,
        allowText: true,
      });
    expect(ask('どれを足しますか', { label: '流れ' })).toMatchObject({ multiple: false });
    expect(ask('どれを足しますか', { label: '流れ' }, true)).toMatchObject({ multiple: true });
    expect(ask('どれを足しますか', { label: '流れ（lpblock-steps）' })).toBeNull();
    expect(ask('lpblock-steps でよいですか', { label: '流れ' })).toBeNull();
    expect(ask('どれを足しますか', { label: '流れ', colors: ['#1D4F8C'] })).toBeNull();
    // 見本の付かない質問は、いままでどおり受け付ける
    expect(ask('どれですか', { label: 'lpblock-steps', value: 'any' })).not.toBeNull();
    expect(ask('どれですか', { label: 'ボタン', value: 'lpblock-button' })).not.toBeNull();
  });

  it('LP の見出しの飾り・開始ボタンの動きの見本が付く質問は、文や選択肢に値がある・複数選べる・色が付いている・2 つが混ざるなら受け付けない（lp-accent-choice-samples.md の R4）', () => {
    const ask = (
      text: string,
      option: { label: string; value?: string; colors?: string[] },
      { multiple = false, others = [] as { label: string; value: string }[] } = {},
    ) =>
      parseQuestion('q', {
        text,
        options: [{ value: 'lphead-marker', ...option }, ...others],
        multiple,
        allowText: true,
      });
    const underline = { label: '短い下線', value: 'lphead-underline' };
    const ripple = { label: '輪が広がる', value: 'lpgo-ripple' };
    expect(ask('どれにしますか', { label: '蛍光ペン' }, { others: [underline] })).not.toBeNull();
    expect(ask('どれにしますか', ripple)).not.toBeNull();
    expect(ask('どれにしますか', { label: '蛍光ペン（lphead-marker）' })).toBeNull();
    expect(ask('lphead-marker でよいですか', { label: '蛍光ペン' })).toBeNull();
    expect(ask('lpgo- から選んでください', ripple)).toBeNull();
    expect(ask('どれにしますか', { label: '蛍光ペン' }, { multiple: true })).toBeNull();
    expect(ask('どれにしますか', ripple, { multiple: true })).toBeNull();
    expect(ask('どれにしますか', { label: '蛍光ペン', colors: ['#1D4F8C'] })).toBeNull();
    expect(ask('どれにしますか', { ...ripple, colors: ['#1D4F8C'] })).toBeNull();
    expect(ask('どれにしますか', { label: '蛍光ペン' }, { others: [ripple] })).toBeNull();
    // 見本の付かない質問は、いままでどおり受け付ける
    expect(ask('どれですか', { label: 'lphead-marker', value: 'any' })).not.toBeNull();
    expect(
      ask('どれですか', { label: '帯', value: 'lphead-ribbon' }, { multiple: true }),
    ).not.toBeNull();
  });

  it('見つけたときの光の見本の質問で、値の前置きを見せる・複数選べる・色を付けるものは作り直させる（found-light-choice-samples.md の R4）', () => {
    const frame = { label: '縁を走る光：額のように', value: 'foundlight-frame' };
    const ask = (text: string, option: object = {}, multiple = false) =>
      parseQuestion('q1', {
        text,
        options: [{ ...frame, ...option }],
        multiple,
        allowText: true,
      });
    expect(ask('どの光にしますか')).not.toBeNull();
    expect(ask('どの光にしますか', {}, true)).toBeNull();
    expect(ask('どの光にしますか', { colors: ['#E8505B'] })).toBeNull();
    expect(ask('どの光にしますか', { label: '縁を走る光（foundlight-frame）' })).toBeNull();
    expect(ask('foundlight- から選んでください')).toBeNull();
    // 見本の付かない質問は、いままでどおり
    expect(ask('どれですか', { value: 'foundlight-flash' }, true)).not.toBeNull();
    expect(ask('foundlight- とは何ですか', { value: 'any' })).not.toBeNull();
  });

  it('押したときの演出の見本が付く質問は、文や選択肢に値がある・複数選べる・色が付いているなら受け付けない（tap-choice-samples.md の R4）', () => {
    const ask = (
      text: string,
      option: { label: string; value?: string; colors?: string[] },
      multiple = false,
    ) =>
      parseQuestion('q', {
        text,
        options: [{ value: 'tapburst-confetti', ...option }],
        multiple,
        allowText: true,
      });
    const fall = { label: 'ハート', value: 'tapfall-hearts' };
    expect(ask('どれにしますか', { label: '紙吹雪' })).not.toBeNull();
    expect(ask('どれにしますか', fall)).not.toBeNull();
    expect(ask('どれにしますか', { label: '紙吹雪（tapburst-confetti）' })).toBeNull();
    expect(ask('tapfall- から選んでください', fall)).toBeNull();
    expect(ask('どれにしますか', { label: '紙吹雪' }, true)).toBeNull();
    expect(ask('どれにしますか', { ...fall, colors: ['#1D4F8C'] })).toBeNull();
    expect(ask('どれにしますか', fall, true)).toBeNull();
    expect(ask('どれにしますか', { label: '紙吹雪', colors: ['#1D4F8C'] })).toBeNull();
    expect(ask('tapfall- から選んでください', { label: '紙吹雪' })).toBeNull();
    const pair = (value: string, label = 'ハート') =>
      parseQuestion('q', {
        text: 'どれにしますか',
        options: [
          { label: '紙吹雪', value: 'tapburst-confetti' },
          { label, value },
        ],
        multiple: false,
        allowText: true,
      });
    expect(pair('tapburst-hearts')).not.toBeNull();
    expect(pair('tapfall-hearts')).toBeNull();
    expect(pair('any', 'おまかせ（tapburst-hearts）')).toBeNull();
    // 見本の付かない質問は、いままでどおり受け付ける
    expect(ask('どれですか', { label: 'tapburst-confetti', value: 'any' })).not.toBeNull();
    expect(ask('どれですか', { label: '雪', value: 'tapburst-snow' }, true)).not.toBeNull();
  });

  it('押したときの音を聞いて選ぶ質問は、文や選択肢に音の値がある・複数選べる・色が付いているなら受け付けない（tap-sound-choice-samples.md の R3）', () => {
    const ask = (
      text: string,
      option: { label: string; value?: string; colors?: string[] },
      multiple = false,
    ) =>
      parseQuestion('q', {
        text,
        options: [{ value: 'tapsound-drum', ...option }],
        multiple,
        allowText: true,
      });
    expect(ask('どの音にしますか', { label: '太鼓' })).toMatchObject({
      options: [{ label: '太鼓' }],
    });
    expect(ask('どの音にしますか', { label: '太鼓（tapsound-drum）' })).toBeNull();
    expect(ask('tapsound-drum でよいですか', { label: '太鼓' })).toBeNull();
    expect(ask('どの音にしますか', { label: '太鼓' }, true)).toBeNull();
    expect(ask('どの音にしますか', { label: '太鼓', colors: ['#1D4F8C'] })).toBeNull();
    // 聞いて選ぶ選択肢の無い質問は、いままでどおり受け付ける
    expect(ask('どれですか', { label: 'tapsound-drum', value: 'any' })).not.toBeNull();
    expect(ask('どれですか', { label: 'なし', value: 'tapsound-none' }, true)).toMatchObject({
      multiple: true,
    });
  });

  it('見た目の見本が付く質問は、文や選択肢にセットの値か色コードがあれば受け付けない（look-choice-samples.md の R2）', () => {
    const ask = (text: string, label: string, value = 'look-japanese') =>
      parseQuestion('q', { text, options: [{ label, value }], multiple: false, allowText: true });
    expect(ask('どの見た目にしますか', '和：落ち着いた')).toMatchObject({
      options: [{ label: '和：落ち着いた' }],
    });
    expect(ask('どの見た目にしますか', '和（look-japanese）')).toBeNull();
    expect(ask('look-japanese でよいですか', '和')).toBeNull();
    expect(ask('どの見た目にしますか', '和（#B3312D）')).toBeNull();
    expect(ask('#b3312d でよいですか', '和')).toBeNull();
    expect(ask('どれですか', 'look-japanese #B3312D', 'any')).toMatchObject({ text: 'どれですか' });
    // 見本の付かない選択肢の文も画面に出る
    const mixed = (label: string) =>
      parseQuestion('q', {
        text: 'どの見た目にしますか',
        options: [
          { label: '和', value: 'look-japanese' },
          { label, value: 'any' },
        ],
        multiple: false,
        allowText: true,
      });
    expect(mixed('おまかせ')).not.toBeNull();
    expect(mixed('いまの #b3312d')).toBeNull();
    expect(mixed('look-sea 以外')).toBeNull();
  });

  it('見た目の見本が付く質問は、複数選べる・色の見本も付くなら受け付けない（どれを書き出すか決まらない。look-choice-samples.md の R4）', () => {
    const japanese = { label: '和', value: 'look-japanese' };
    const ask = (options: unknown[], multiple: boolean) =>
      parseQuestion('q', { text: 'どれにしますか', options, multiple, allowText: true });
    expect(ask([japanese], false)).not.toBeNull();
    expect(ask([japanese], true)).toBeNull();
    expect(ask([{ ...japanese, colors: ['#0000FF'] }], false)).toBeNull();
    const navy = { label: '紺', value: 'navy', colors: ['#14213D'] };
    expect(ask([japanese, navy], false)).not.toBeNull();
    expect(ask([navy], true)).not.toBeNull();
  });

  it('型の見本が付く質問は、文や選択肢にプリセットの値の前置きがあれば受け付けない（preset-choice-samples.md の R2）', () => {
    const ask = (text: string, label: string, value = 'preset-popOut') =>
      parseQuestion('q', { text, options: [{ label, value }], multiple: false, allowText: true });
    expect(ask('どの型にしますか', '飛び出す演出')).toMatchObject({
      options: [{ label: '飛び出す演出' }],
    });
    expect(ask('どの型にしますか', '飛び出す演出（preset-popOut）')).toBeNull();
    expect(ask('preset-popOut でよいですか', '飛び出す演出')).toBeNull();
    expect(ask('どれですか', 'preset-popOut', 'any')).toMatchObject({ text: 'どれですか' });
  });

  it('見本の色が付いた質問は、文や選択肢に色コードがあれば受け付けない（color-choice-samples.md の R2）', () => {
    const navy = { label: '紺', value: 'navy', colors: ['#14213D'] };
    const any = { label: 'おまかせ', value: 'any' };
    const ask = (text: string, options: unknown[]) =>
      parseQuestion('t', { ...input, text, options });
    expect(ask('どの色？', [navy, any])).not.toBeNull();
    expect(ask('どの色？', [{ ...navy, label: '紺（#14213d）' }, any])).toBeNull();
    expect(ask('どの色？', [navy, { ...any, label: 'いまの #FCA311' }])).toBeNull();
    expect(ask('#14213D でよいですか？', [navy])).toBeNull();
    // 番号やハッシュタグは断らない
    expect(ask('どの色？', [{ ...navy, label: '#夏祭り の紺 #1' }])).not.toBeNull();
  });

  it.each([[['#14213D']], [['navy']], [[]], [Array(6).fill('#14213D')]])(
    'まとめた質問の選択肢に付いた色は、形によらず捨てて受け付ける: %j（color-choice-samples.md の R3）',
    (colors) => {
      const options = [{ label: '紺', value: 'navy', colors }];
      const part = { ...input, options };
      const question = parseQuestion('t', {
        text: '教えてください',
        options: [],
        multiple: false,
        allowText: false,
        questions: [
          { ...part, label: '用途' },
          { ...part, label: '雰囲気' },
        ],
      });
      expect(question?.parts?.map((p) => p.options)).toEqual([
        [{ label: '紺', value: 'navy' }],
        [{ label: '紺', value: 'navy' }],
      ]);
    },
  );

  it('image が true なら、選択肢を「画像を使わない」だけにした画像のカードにする', () => {
    const card = {
      id: 't',
      text: 'LP に載せるロゴを選んでください',
      options: [{ label: '画像を使わない', value: 'skip' }],
      multiple: false,
      allowText: false,
      image: true,
      purpose: 'lp',
    };
    const base = { text: card.text, image: true, purpose: 'lp' };
    expect(parseQuestion('t', { ...base, options: [], multiple: false, allowText: false })).toEqual(
      card,
    );
    // 画像のカードに選択肢・自由記述は出さない（Claude が付けても使わない）
    expect(
      parseQuestion('t', { ...base, options: input.options, multiple: true, allowText: true }),
    ).toEqual(card);
    expect(
      parseQuestion('t', { ...base, options: [], multiple: false, allowText: false, image: 'yes' }),
    ).toBeNull();
  });

  it('動画・声のカードの「使わない」は用途に合わせた文にする', () => {
    const base = {
      text: '動画を送ってください',
      options: [],
      multiple: false,
      allowText: false,
      image: true,
    };
    expect(parseQuestion('q', { ...base, purpose: 'video' })?.options).toEqual([
      { label: '動画を使わない', value: 'skip' },
    ]);
    expect(parseQuestion('q', { ...base, purpose: 'audio' })?.options).toEqual([
      { label: '声を使わない', value: 'skip' },
    ]);
    expect(parseQuestion('q', { ...base, purpose: 'target' })).toMatchObject({
      purpose: 'target',
      options: [],
    });
  });

  it('画像のカードは用途（lp / background）を必ず持つ', () => {
    const base = {
      text: '360 度の写真を選んでください',
      options: [],
      multiple: false,
      allowText: false,
    };
    expect(parseQuestion('t', { ...base, image: true, purpose: 'background' })).toEqual({
      id: 't',
      ...base,
      options: [{ label: '画像を使わない', value: 'skip' }],
      image: true,
      purpose: 'background',
    });
    expect(parseQuestion('t', { ...base, image: true })).toBeNull();
    expect(parseQuestion('t', { ...base, image: true, purpose: 'logo' })).toBeNull();
    // 画像のカードでない質問の用途は使わない
    expect(parseQuestion('t', { ...input, purpose: 'background' })).toEqual({
      id: 't',
      ...input,
      image: false,
    });
  });

  it('選択肢が無くても自由記述があればよい', () => {
    expect(parseQuestion('t', { ...input, options: [] })?.options).toEqual([]);
    expect(parseQuestion('t', { ...input, allowText: false })?.allowText).toBe(false);
  });

  it('答えようのない質問・範囲外の値は null', () => {
    expect(parseQuestion('t', { ...input, options: [], allowText: false })).toBeNull();
    expect(parseQuestion('t', { ...input, text: '' })).toBeNull();
    expect(parseQuestion('t', { ...input, text: 'あ'.repeat(201) })).toBeNull();
    expect(parseQuestion('t', { ...input, text: 'あ'.repeat(200) })).not.toBeNull();
    const nine = Array.from({ length: 9 }, (_, i) => ({ label: `${i}`, value: `${i}` }));
    expect(parseQuestion('t', { ...input, options: nine })).toBeNull();
    expect(parseQuestion('t', { ...input, options: nine.slice(1) })).not.toBeNull();
    expect(parseQuestion('t', { ...input, options: [{ label: '', value: 'a' }] })).toBeNull();
    expect(parseQuestion('t', { ...input, options: [{ label: 'a', value: '' }] })).toBeNull();
    expect(
      parseQuestion('t', { ...input, options: [{ label: 'a'.repeat(41), value: 'a' }] }),
    ).toBeNull();
    expect(
      parseQuestion('t', { ...input, options: [{ label: 'a', value: 'a'.repeat(41) }] }),
    ).toBeNull();
    expect(
      parseQuestion('t', { ...input, options: [{ label: 'a'.repeat(40), value: 'a'.repeat(40) }] }),
    ).not.toBeNull();
    expect(parseQuestion('t', { ...input, multiple: 'no' })).toBeNull();
    expect(parseQuestion('t', null)).toBeNull();
  });
  describe('まとめた質問', () => {
    const part = (label: string) => ({
      label,
      text: `${label}は？`,
      options: [{ label: '夜', value: 'night' }],
      multiple: false,
      allowText: true,
    });
    const bundle = {
      text: 'まず土台を教えてください',
      options: [],
      multiple: false,
      allowText: false,
      questions: [part('用途'), part('雰囲気')],
    };

    it('questions を渡すと、前置きの文と質問の並びを持つ質問にする', () => {
      expect(parseQuestion('t', bundle)).toEqual({
        id: 't',
        text: 'まず土台を教えてください',
        options: [],
        multiple: false,
        allowText: false,
        image: false,
        parts: [part('用途'), part('雰囲気')],
      });
      expect(parseQuestion('t', { ...bundle, image: false })?.parts).toHaveLength(2);
    });

    it('形の見本が付くカードは、どの文に形の値があっても受け付けない（first-card-shape-samples.md の R3）', () => {
      const ask = (over: object = {}, text = bundle.text, value = 'shape-star') =>
        parseQuestion('t', {
          ...bundle,
          text,
          questions: [
            part('用途'),
            { ...part('オブジェクト'), options: [{ label: '星', value }], ...over },
          ],
        });
      expect(ask()?.parts?.[1]?.options).toEqual([{ label: '星', value: 'shape-star' }]);
      expect(ask({ options: [{ label: '星（shape-star）', value: 'shape-star' }] })).toBeNull();
      expect(ask({ text: 'shape-star はどうですか' })).toBeNull();
      expect(ask({ label: 'shape-の形' })).toBeNull();
      expect(ask({}, 'shape- から選びます')).toBeNull();
      // 形の見本が付かないカードは、いままでどおり受け付ける
      expect(ask({}, 'shape- から選びます', 'star')).toMatchObject({ id: 't' });
    });

    it('1 問の質問には parts を付けない', () => {
      expect(parseQuestion('t', input)).not.toHaveProperty('parts');
    });

    it('質問は 2〜4 個', () => {
      const parts = ['a', 'b', 'c', 'd', 'e'].map(part);
      expect(parseQuestion('t', { ...bundle, questions: parts.slice(0, 1) })).toBeNull();
      expect(parseQuestion('t', { ...bundle, questions: parts.slice(0, 2) })?.parts).toEqual(
        parts.slice(0, 2),
      );
      expect(parseQuestion('t', { ...bundle, questions: parts.slice(0, 4) })?.parts).toEqual(
        parts.slice(0, 4),
      );
      expect(parseQuestion('t', { ...bundle, questions: parts })).toBeNull();
      expect(parseQuestion('t', { ...bundle, questions: [] })).toBeNull();
    });

    it('見出しは 1〜20 文字、質問文は 1〜200 文字、選択肢は 8 個まで', () => {
      const withFirst = (p: object) => ({
        ...bundle,
        questions: [{ ...part('a'), ...p }, part('b')],
      });
      expect(parseQuestion('t', withFirst({ label: '' }))).toBeNull();
      expect(parseQuestion('t', withFirst({ label: 'あ'.repeat(21) }))).toBeNull();
      expect(parseQuestion('t', withFirst({ label: 'あ'.repeat(20) }))?.parts?.[0]?.label).toBe(
        'あ'.repeat(20),
      );
      expect(parseQuestion('t', withFirst({ text: '' }))).toBeNull();
      expect(parseQuestion('t', withFirst({ text: 'あ'.repeat(201) }))).toBeNull();
      expect(parseQuestion('t', withFirst({ text: 'あ'.repeat(200) }))?.parts?.[0]?.text).toBe(
        'あ'.repeat(200),
      );
      const nine = Array.from({ length: 9 }, (_, i) => ({ label: `${i}`, value: `${i}` }));
      expect(parseQuestion('t', withFirst({ options: nine }))).toBeNull();
      expect(
        parseQuestion('t', withFirst({ options: nine.slice(1) }))?.parts?.[0]?.options,
      ).toEqual(nine.slice(1));
      expect(parseQuestion('t', withFirst({ multiple: 'yes' }))).toBeNull();
    });

    it('見出しは前後の空白を除いて受け付け、空白だけ・改行・コロンを含むものは null', () => {
      const withFirst = (p: object) => ({
        ...bundle,
        questions: [{ ...part('a'), ...p }, part('b')],
      });
      expect(parseQuestion('t', withFirst({ label: ' 用途 ' }))?.parts?.[0]?.label).toBe('用途');
      for (const label of [' ', '　', '用途\n雰囲気', '用途\r雰囲気', '用途:', '用途：']) {
        expect(parseQuestion('t', withFirst({ label }))).toBeNull();
      }
      // 前後の空白を除いて同じなら重複
      expect(
        parseQuestion('t', { ...bundle, questions: [part('用途'), part('用途 ')] }),
      ).toBeNull();
    });

    it('前置きの文が空白だけなら null', () => {
      expect(parseQuestion('t', { ...bundle, text: '  ' })).toBeNull();
    });

    it('質問文が空白だけなら null', () => {
      const withFirst = (p: object) => ({
        ...bundle,
        questions: [{ ...part('a'), ...p }, part('b')],
      });
      expect(parseQuestion('t', withFirst({ text: '  ' }))).toBeNull();
    });

    it('同じ見出しの質問を含むなら null', () => {
      expect(parseQuestion('t', { ...bundle, questions: [part('用途'), part('用途')] })).toBeNull();
      expect(
        parseQuestion('t', { ...bundle, questions: [part('用途'), part('雰囲気'), part('用途')] }),
      ).toBeNull();
    });

    it('選択肢も自由記述も無い質問を含むなら null', () => {
      const dead = { ...part('a'), options: [], allowText: false };
      expect(parseQuestion('t', { ...bundle, questions: [dead, part('b')] })).toBeNull();
      expect(
        parseQuestion('t', { ...bundle, questions: [{ ...dead, allowText: true }, part('b')] })
          ?.parts?.[0],
      ).toEqual({ ...dead, allowText: true });
    });

    it('前置きに選択肢・複数選択・自由記述を付けたもの、画像のカードと一緒のものは null', () => {
      expect(parseQuestion('t', { ...bundle, options: input.options })).toBeNull();
      expect(parseQuestion('t', { ...bundle, multiple: true })).toBeNull();
      expect(parseQuestion('t', { ...bundle, allowText: true })).toBeNull();
      expect(parseQuestion('t', { ...bundle, image: true })).toBeNull();
      expect(parseQuestion('t', { ...bundle, image: true, purpose: 'lp' })).toBeNull();
    });
  });
});
